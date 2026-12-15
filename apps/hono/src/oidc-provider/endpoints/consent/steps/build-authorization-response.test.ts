import { describe, expect, it, vi } from 'vitest';
import { locationOf } from '../../../../test-support/authorize.js';
import { providerDependencies } from '../../../../test-support/context.js';
import { REDIRECT_URI, decodeJwt, sampleTransaction, verifiesWithRs256 } from '../../../../test-support/screens.js';
import type { AuthorizationResponse, ResponseModeTransaction } from '../../authorize/response-mode.js';
import { sessionResponseExtrasOf } from '../../../session-response.js';
import { buildApprovedConsentRedirect, buildConsentRedirect } from './build-authorization-response.js';

// What the enabled features add to a successful response: a test sets what sessionResponseExtrasOf() returns.
vi.mock('../../../session-response.js', () => ({ sessionResponseExtrasOf: vi.fn() }));

const ISSUER = 'https://op.example.com';
const CLEARED_TRANSACTION_COOKIE = '__Host-oidc_txn=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';

describe('buildConsentRedirect', () => {
  describe('Query response mode', () => {
    // RFC 6749 §4.1.2 / RFC 9207 §2: code, state and iss as query parameters.
    it('should put the parameters and iss into the query of the redirect URI and clear the transaction cookie', async () => {
      const { deps } = await providerDependencies();

      expect(
        await buildConsentRedirect(deps, sampleTransaction(), REDIRECT_URI, { code: 'code-1', state: 'state-1' }, ISSUER),
      ).toEqual({
        kind: 'authorization_response',
        response: { method: 'redirect', location: 'https://rp.example.com/callback?code=code-1&state=state-1&iss=https%3A%2F%2Fop.example.com' },
        cookies: [CLEARED_TRANSACTION_COOKIE],
      });
    });

    // OpenID Connect Session Management 1.0 §2: the pipeline hands the cookies the features add to a successful
    // response (the browser state cookie of session-management).
    it('should set the cookies it is handed after the one that clears the transaction cookie', async () => {
      const { deps } = await providerDependencies();

      const outcome = await buildConsentRedirect(
        deps,
        sampleTransaction(),
        REDIRECT_URI,
        { session_state: 'hash.salt', code: 'code-1', state: 'state-1' },
        ISSUER,
        ['browser_state=value; Path=/'],
      );

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'redirect',
          location: 'https://rp.example.com/callback?session_state=hash.salt&code=code-1&state=state-1&iss=https%3A%2F%2Fop.example.com',
        },
        cookies: [CLEARED_TRANSACTION_COOKIE, 'browser_state=value; Path=/'],
      });
    });

    it('should leave out a parameter without a value', async () => {
      const { deps } = await providerDependencies();

      const outcome = await buildConsentRedirect(
        deps,
        sampleTransaction(),
        REDIRECT_URI,
        { code: 'code-1', state: undefined },
        ISSUER,
      );

      expect(outcome).toMatchObject({
        response: { method: 'redirect', location: 'https://rp.example.com/callback?code=code-1&iss=https%3A%2F%2Fop.example.com' },
      });
    });

    // RFC 6749 §3.1.2: the query component of the redirection endpoint is retained.
    it('should keep the query the redirect URI already has', async () => {
      const { deps } = await providerDependencies();

      const outcome = await buildConsentRedirect(
        deps,
        sampleTransaction(),
        'https://rp.example.com/callback?tenant=a',
        { code: 'code-1' },
        ISSUER,
      );

      expect(outcome).toMatchObject({
        response: { method: 'redirect', location: 'https://rp.example.com/callback?tenant=a&code=code-1&iss=https%3A%2F%2Fop.example.com' },
      });
    });
  });

  describe('Response mode of a feature', () => {
    // Form Post Response Mode §2: the parameters and iss are posted from a form.
    it('should answer a form_post transaction with the form the browser posts to the redirect URI', async () => {
      const { deps } = await providerDependencies();
      const transaction: ResponseModeTransaction = { ...sampleTransaction(), responseMode: 'form_post' };

      const outcome = await buildConsentRedirect(deps, transaction, REDIRECT_URI, { code: 'code-1', state: 'state-1' }, ISSUER);

      expect(outcome).toEqual({
        kind: 'authorization_response',
        response: {
          method: 'form_post',
          action: REDIRECT_URI,
          fields: { code: 'code-1', state: 'state-1', iss: ISSUER },
        },
        cookies: [CLEARED_TRANSACTION_COOKIE],
      });
    });

    // JARM §2.3.1: the parameters are signed into the single response query parameter.
    it('should answer a query.jwt transaction with a signed response JWT instead of plain parameters', async () => {
      const { deps, signingKey } = await providerDependencies();
      const transaction: ResponseModeTransaction = { ...sampleTransaction(), responseMode: 'query.jwt' };

      const outcome = await buildConsentRedirect(deps, transaction, REDIRECT_URI, { code: 'code-1', state: 'state-1' }, ISSUER);

      expect(outcome).toMatchObject({ kind: 'authorization_response', cookies: [CLEARED_TRANSACTION_COOKIE] });
      const redirectResponse = (outcome as { response: AuthorizationResponse }).response;
      expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
      const location = new URL(locationOf(redirectResponse));
      const responseJwt = location.searchParams.get('response') ?? '';
      expect(location.origin + location.pathname).toBe(REDIRECT_URI);
      expect([...location.searchParams.keys()]).toEqual(['response']);
      expect(decodeJwt(responseJwt).payload).toMatchObject({
        code: 'code-1',
        state: 'state-1',
        iss: ISSUER,
        aud: 'client-1',
      });
      expect(await verifiesWithRs256(responseJwt, signingKey)).toBe(true);
    });

    it('should fail for a response mode no enabled feature answers in', async () => {
      const { deps } = await providerDependencies();
      const transaction: ResponseModeTransaction = { ...sampleTransaction(), responseMode: 'form_post.jwt' };

      await expect(buildConsentRedirect(deps, transaction, REDIRECT_URI, { code: 'code-1' }, ISSUER)).rejects.toThrow(
        'No enabled feature answers in the response mode "form_post.jwt"',
      );
    });
  });
});

describe('buildApprovedConsentRedirect', () => {
  // OpenID Connect Session Management 1.0 §2: session_state in the successful response, with the browser state cookie.
  it('should add the parameters and the cookies of the features to the response, the code and state winning', async () => {
    const { deps } = await providerDependencies();
    vi.mocked(sessionResponseExtrasOf).mockResolvedValueOnce({
      parameters: { session_state: 'hash.salt', state: 'replaced' },
      cookies: ['browser_state=value; Path=/'],
    });

    const outcome = await buildApprovedConsentRedirect(
      deps,
      sampleTransaction(),
      { subject: 'alice', authTime: 1700000000, sessionId: 'session-1' },
      REDIRECT_URI,
      { code: 'code-1', state: 'state-1' },
      ISSUER,
    );

    expect(outcome).toEqual({
      kind: 'authorization_response',
      response: {
        method: 'redirect',
        location: 'https://rp.example.com/callback?session_state=hash.salt&state=state-1&code=code-1&iss=https%3A%2F%2Fop.example.com',
      },
      cookies: [CLEARED_TRANSACTION_COOKIE, 'browser_state=value; Path=/'],
    });
  });

  it('should ask the features with the session id of the browser session, the client and the redirect URI', async () => {
    const { deps } = await providerDependencies();
    vi.mocked(sessionResponseExtrasOf).mockResolvedValueOnce({ parameters: {}, cookies: [] });

    await buildApprovedConsentRedirect(
      deps,
      sampleTransaction(),
      { subject: 'alice', authTime: 1700000000, sessionId: 'session-1' },
      REDIRECT_URI,
      { code: 'code-1', state: 'state-1' },
      ISSUER,
    );

    expect(vi.mocked(sessionResponseExtrasOf)).toHaveBeenLastCalledWith('session-1', { clientId: 'client-1', redirectUri: REDIRECT_URI });
  });

  // JARM §2.3.1: the parameters of the features are signed into the response JWT with the code.
  it('should put the parameters of the features into the response JWT of a query.jwt transaction', async () => {
    const { deps } = await providerDependencies();
    vi.mocked(sessionResponseExtrasOf).mockResolvedValueOnce({ parameters: { session_state: 'hash.salt' }, cookies: [] });
    const transaction: ResponseModeTransaction = { ...sampleTransaction(), responseMode: 'query.jwt' };

    const outcome = await buildApprovedConsentRedirect(
      deps,
      transaction,
      { subject: 'alice', authTime: 1700000000, sessionId: 'session-1' },
      REDIRECT_URI,
      { code: 'code-1', state: 'state-1' },
      ISSUER,
    );
    const location = new URL(locationOf((outcome as { response: AuthorizationResponse }).response));

    expect(decodeJwt(location.searchParams.get('response') ?? '').payload).toMatchObject({
      session_state: 'hash.salt',
      code: 'code-1',
      state: 'state-1',
    });
  });
});
