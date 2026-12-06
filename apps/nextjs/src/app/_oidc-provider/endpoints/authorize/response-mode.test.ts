import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/dependencies';
import { decodeJwt, verifyRs256Jwt } from '../../../../test-support/jwt';
import { es256Key, rs256Key } from '../../../../test-support/keys';
import { locationOf } from '../../../../test-support/responses';
import { plainQueryResponse, restoreResponseMode, type ResponseModeTransaction } from './response-mode';

const ISSUER = 'https://op.example.com';
const REDIRECT_URI = 'https://rp.example.com/callback';
/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW_SECONDS = 1767225600;

/** A transaction as /authorize stores it, for client-1. */
function transaction(responseMode?: string): ResponseModeTransaction {
  return {
    clientId: 'client-1',
    redirectUri: REDIRECT_URI,
    redirectUriExplicit: true,
    responseType: 'code',
    scope: 'openid',
    csrfToken: 'csrf-1',
    createdAt: NOW_SECONDS * 1000,
    expiresAt: NOW_SECONDS * 1000 + 600_000,
    failedAttempts: 0,
    ...(responseMode === undefined ? {} : { responseMode }),
  };
}

describe('restoreResponseMode', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW_SECONDS * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return undefined for a transaction that asked for no response mode', async () => {
    const deps = await providerDependencies();

    expect(restoreResponseMode(deps, transaction())).toBeUndefined();
  });

  // JARM §2.3.1 / §3: /consent answers in the query.jwt mode the authorization
  // request asked for, signed with the RS256 key of the general signing keys.
  it('should restore the query.jwt mode of the jarm feature for the client of the transaction', async () => {
    const signingKey = await rs256Key();
    const deps = await providerDependencies({ signingKeys: [await es256Key(), signingKey] });

    const mode = restoreResponseMode(deps, transaction('query.jwt'));
    const redirectResponse = await mode?.respond(REDIRECT_URI, { code: 'code-1', state: 'state-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const location = new URL(locationOf(redirectResponse));
    const jwt = location.searchParams.get('response') ?? '';

    expect(mode?.name).toBe('query.jwt');
    expect([...location.searchParams.keys()]).toEqual(['response']);
    expect(decodeJwt(jwt).payload).toEqual({
      code: 'code-1',
      state: 'state-1',
      iss: ISSUER,
      aud: 'client-1',
      exp: NOW_SECONDS + 60,
    });
    expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
  });

  // Form Post Response Mode §2: /consent answers in the form_post mode the authorization request asked for.
  it('should restore the form_post mode', async () => {
    const deps = await providerDependencies();

    const mode = restoreResponseMode(deps, transaction('form_post'));

    expect(mode?.name).toBe('form_post');
    expect(await mode?.respond(REDIRECT_URI, { code: 'code-1', state: 'state-1' })).toEqual({
      method: 'form_post',
      action: REDIRECT_URI,
      fields: { code: 'code-1', state: 'state-1', iss: ISSUER },
    });
  });

  it('should throw for a response mode that no enabled feature answers in', async () => {
    const deps = await providerDependencies();

    expect(() => restoreResponseMode(deps, transaction('form_post.jwt'))).toThrow(
      'No enabled feature answers in the response mode "form_post.jwt"',
    );
  });
});

describe('plainQueryResponse', () => {
  // RFC 6749 §4.1.2 / RFC 9207 §2: the plain query response carries iss beside the parameters.
  it('should redirect with the parameters and iss in the query of the redirect URI', () => {
    expect(plainQueryResponse(REDIRECT_URI, { code: 'code-1', state: 'state-1' }, ISSUER)).toEqual({
      method: 'redirect',
      location: 'https://rp.example.com/callback?code=code-1&state=state-1&iss=https%3A%2F%2Fop.example.com',
    });
  });

  it('should keep the query of the redirect URI and leave out a parameter without a value', () => {
    const response = plainQueryResponse(
      `${REDIRECT_URI}?tenant=a`,
      { error: 'access_denied', error_description: undefined, state: '' },
      ISSUER,
    );

    expect(response).toEqual({
      method: 'redirect',
      location: 'https://rp.example.com/callback?tenant=a&error=access_denied&iss=https%3A%2F%2Fop.example.com',
    });
  });

  // RFC 9207 §2: iss is the issuer of this OP, never a value handed in with the parameters.
  it('should set iss to the issuer even when the parameters carry another one', () => {
    const response = plainQueryResponse(REDIRECT_URI, { code: 'code-1', iss: 'https://evil.example.com' }, ISSUER);

    expect(new URL(locationOf(response)).searchParams.getAll('iss')).toEqual([ISSUER]);
  });
});
