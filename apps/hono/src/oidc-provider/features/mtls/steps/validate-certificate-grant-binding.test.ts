import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context.js';
import { dpopKey, dpopProof } from '../../../../test-support/dpop.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import {
  OTHER_CERTIFICATE,
  OTHER_CERTIFICATE_THUMBPRINT,
  RFC9440_CERTIFICATE,
  RFC9440_CERTIFICATE_THUMBPRINT,
  clientCertHeader,
} from '../../../../test-support/mtls.js';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  NOW,
  REDIRECT_URI,
  basicAuthorization,
  confidentialClient,
  decodeJwt,
  storedAuthorizationCode,
  storedRefreshToken,
} from '../../../../test-support/token.js';
import { createApp } from '../../../app.js';
import type { ClientRegistration } from '../../../config.js';
import { createClientKeyResolver, createClientResolver, registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { TokenEndpointError } from '../../../endpoints/token/response.js';
import { validateCertificateGrantBinding } from './validate-certificate-grant-binding.js';

const TOKEN_ENDPOINT = `${TEST_ISSUER}/token`;
// RFC 7636 §4.1 / §4.2: a 46-character verifier and its S256 challenge.
const CODE_VERIFIER = 'verifier-0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE_CHALLENGE = 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU';
/** The public client (none) registered for certificate-bound access tokens (RFC 8705 §4). */
const PUBLIC_CERTIFICATE_BOUND: Partial<ClientRegistration> = {
  clientSecret: undefined,
  tokenEndpointAuthMethods: ['none'],
  tlsClientCertificateBoundAccessTokens: true,
};
/** A public client that did not register certificate-bound access tokens. */
const PUBLIC_UNBOUND: Partial<ClientRegistration> = { clientSecret: undefined, tokenEndpointAuthMethods: ['none'] };
const NO_CERTIFICATE = 'The refresh token is bound to a client certificate, but no client certificate was presented';
const ANOTHER_CERTIFICATE = 'The refresh token is bound to a different client certificate';

interface TokenBody {
  access_token: string;
  token_type?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

/**
 * The provider on an in-memory database, with client-1 registered as given
 * (a public client registered for certificate-bound access tokens unless
 * said otherwise), and code-1 and refresh-1 stored for it. refresh-1 is bound
 * to the certificate of boundThumbprint when given.
 */
async function provider(options: { client?: Partial<ClientRegistration>; boundThumbprint?: string } = {}) {
  const db = createEmptyDatabase();
  const stores = createProviderStores(db);
  await registerClient(db, confidentialClient(options.client ?? PUBLIC_CERTIFICATE_BOUND));
  await stores.authCodeStore.set(
    'code-1',
    storedAuthorizationCode({ scope: ['openid', 'offline_access'], codeChallenge: CODE_CHALLENGE, codeChallengeMethod: 'S256' }),
  );
  await stores.refreshTokenStore.set('refresh-1', {
    ...storedRefreshToken({ sessionId: undefined }),
    ...(options.boundThumbprint === undefined ? {} : { cnf: { 'x5t#S256': options.boundThumbprint } }),
  });
  const app = createApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: stores,
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    config: { issuer: TEST_ISSUER },
  });
  // A public client sends its client_id and no credential; a confidential one adds its Authorization header.
  const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
    app.request(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams({ client_id: CLIENT_ID, ...fields }).toString(),
    });
  const exchangeCode = (headers: Record<string, string> = {}) =>
    post({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER }, headers);
  const refresh = (headers: Record<string, string> = {}, refreshToken = 'refresh-1') =>
    post({ grant_type: 'refresh_token', refresh_token: refreshToken }, headers);
  return { stores, exchangeCode, refresh };
}

/** The Client-Cert header a TLS terminator hands over for a certificate (RFC 9440 §2.2). */
function withCertificate(certificate: string): Record<string, string> {
  return { 'Client-Cert': clientCertHeader(certificate) };
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, TokenBody]> {
  return [response.status, (await response.json()) as TokenBody];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('validateCertificateGrantBinding', () => {
  // RFC 8705 §4: the refresh token of a public client is bound to the certificate, and the binding is checked when it is presented.
  describe('a refresh token bound to a certificate', () => {
    it('should refresh with the certificate, and bind the access token and the rotated refresh token to it', async () => {
      const { stores, refresh } = await provider({ boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });

      const [status, body] = await answerOf(await refresh(withCertificate(RFC9440_CERTIFICATE)));

      expect(status).toBe(200);
      expect(body.token_type).toBe('Bearer');
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
      expect(await stores.refreshTokenStore.get(body.refresh_token as string)).toMatchObject({
        cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
      });
      expect((await stores.refreshTokenStore.get('refresh-1'))?.used).toBe(true);
    });

    // The request is of a client registered for certificate-bound access tokens, which [bind-client-certificate] rejects
    // without a certificate as invalid_request: this block runs first, so the presented refresh token is what is refused.
    it.each([
      ['without a certificate', {}, NO_CERTIFICATE],
      ['with a Client-Cert header that is not a certificate in a Byte Sequence', { 'Client-Cert': RFC9440_CERTIFICATE }, NO_CERTIFICATE],
      ['with another certificate', withCertificate(OTHER_CERTIFICATE), ANOTHER_CERTIFICATE],
    ])('should reject the refresh %s with an uncacheable invalid_grant, and leave the refresh token unused', async (_name, headers, description) => {
      const { stores, refresh } = await provider({ boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });

      const response = await refresh(headers);

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await answerOf(response)).toEqual([400, { error: 'invalid_grant', error_description: description }]);
      expect((await stores.refreshTokenStore.get('refresh-1'))?.used).toBe(false);
    });

    // The refresh token is refused before the DPoP header of a certificate-bound client is.
    it('should reject the refresh with a DPoP proof and no certificate as invalid_grant', async () => {
      const { refresh } = await provider({ boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });
      const proof = await dpopProof(await dpopKey(), { htm: 'POST', htu: TOKEN_ENDPOINT });

      const [status, body] = await answerOf(await refresh({ DPoP: proof }));

      expect([status, body.error, body.error_description]).toEqual([400, 'invalid_grant', NO_CERTIFICATE]);
    });

    // OAuth 2.1 §4.3.1: the grant validation revokes the tokens of a rotated refresh token presented again.
    it('should leave a used refresh token to the grant validation, which rejects the replay and revokes the grant', async () => {
      const { stores, refresh } = await provider({ boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });
      const [, rotated] = await answerOf(await refresh(withCertificate(RFC9440_CERTIFICATE)));

      const response = await refresh(withCertificate(OTHER_CERTIFICATE));

      expect(await answerOf(response)).toEqual([400, { error: 'invalid_grant', error_description: 'Refresh token has already been used' }]);
      expect(await stores.refreshTokenStore.get(rotated.refresh_token as string)).toBeUndefined();
    });

    it('should leave a refresh token of another client to the grant validation', async () => {
      const { stores, refresh } = await provider();
      const otherClientRefreshToken = {
        ...storedRefreshToken({ clientId: 'client-2', sessionId: undefined }),
        cnf: { 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT },
      };
      await stores.refreshTokenStore.set('refresh-2', otherClientRefreshToken);

      const response = await refresh(withCertificate(RFC9440_CERTIFICATE), 'refresh-2');

      expect(await answerOf(response)).toEqual([
        400,
        { error: 'invalid_grant', error_description: 'Refresh token was issued to a different client' },
      ]);
    });

    // The binding is of the refresh token: it holds after the registration of the client changed.
    describe('of a client that no longer registers certificate-bound access tokens', () => {
      it('should still reject the refresh without the certificate', async () => {
        const { stores, refresh } = await provider({ client: PUBLIC_UNBOUND, boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });

        const response = await refresh();

        expect(await answerOf(response)).toEqual([400, { error: 'invalid_grant', error_description: NO_CERTIFICATE }]);
        expect((await stores.refreshTokenStore.get('refresh-1'))?.used).toBe(false);
      });

      // What is issued follows the registration as it is now: no token is bound.
      it('should refresh with the certificate, and issue tokens that are not bound', async () => {
        const { stores, refresh } = await provider({ client: PUBLIC_UNBOUND, boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });

        const [status, body] = await answerOf(await refresh(withCertificate(RFC9440_CERTIFICATE)));

        expect(status).toBe(200);
        expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
        expect(await stores.refreshTokenStore.get(body.refresh_token as string)).not.toHaveProperty('cnf');
      });
    });

    // A confidential client that holds a bound refresh token (it was a public client when the token was issued).
    it('should reject the refresh of an authenticated confidential client without the certificate', async () => {
      const { refresh } = await provider({ client: {}, boundThumbprint: RFC9440_CERTIFICATE_THUMBPRINT });

      const response = await refresh({ Authorization: basicAuthorization(CLIENT_ID, CLIENT_SECRET) });

      expect(await answerOf(response)).toEqual([400, { error: 'invalid_grant', error_description: NO_CERTIFICATE }]);
    });
  });

  describe('a refresh token that is not bound to a certificate', () => {
    // A refresh token issued before the client registered the binding: the next one is bound.
    it('should let a public client registered for certificate-bound access tokens use it, and bind the rotated one to the certificate of the request', async () => {
      const { stores, refresh } = await provider();

      const [status, body] = await answerOf(await refresh(withCertificate(OTHER_CERTIFICATE)));

      expect(status).toBe(200);
      expect(await stores.refreshTokenStore.get(body.refresh_token as string)).toMatchObject({
        cnf: { 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT },
      });
    });

    it.each([
      ['without a certificate', {}],
      ['with a certificate', withCertificate(RFC9440_CERTIFICATE)],
    ])('should let a client that did not register the binding use it %s, and keep the rotated one unbound', async (_name, headers) => {
      const { stores, refresh } = await provider({ client: PUBLIC_UNBOUND });

      const [status, body] = await answerOf(await refresh(headers));

      expect(status).toBe(200);
      expect(await stores.refreshTokenStore.get(body.refresh_token as string)).not.toHaveProperty('cnf');
    });

    // A DPoP-bound refresh token carries another confirmation method: the dpop feature checks it.
    it('should leave a refresh token bound to a DPoP key to the dpop feature', async () => {
      const { stores, refresh } = await provider({ client: PUBLIC_UNBOUND });
      const keyBoundRefreshToken = { ...storedRefreshToken({ sessionId: undefined }), cnf: { jkt: 'jkt-1' } };
      await stores.refreshTokenStore.set('refresh-1', keyBoundRefreshToken);

      const response = await refresh(withCertificate(RFC9440_CERTIFICATE));

      expect(await answerOf(response)).toEqual([
        400,
        { error: 'invalid_grant', error_description: 'The grant is bound to a DPoP key, but no DPoP proof was sent' },
      ]);
    });
  });

  // RFC 8705 §4: the refresh token issued to the public client is bound to the certificate of the token request.
  describe('a refresh token the token endpoint issued to a public client registered for certificate-bound access tokens', () => {
    it('should be stored with the cnf x5t#S256 of the certificate of the token request', async () => {
      const { stores, exchangeCode } = await provider();

      const [status, body] = await answerOf(await exchangeCode(withCertificate(RFC9440_CERTIFICATE)));

      expect(status).toBe(200);
      expect(await stores.refreshTokenStore.get(body.refresh_token as string)).toMatchObject({
        cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
      });
    });

    it('should be usable with the same certificate', async () => {
      const { exchangeCode, refresh } = await provider();
      const [, issued] = await answerOf(await exchangeCode(withCertificate(RFC9440_CERTIFICATE)));

      const [status, body] = await answerOf(await refresh(withCertificate(RFC9440_CERTIFICATE), issued.refresh_token));

      expect(status).toBe(200);
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
    });

    it.each([
      ['without a certificate', {}, NO_CERTIFICATE],
      ['with another certificate', withCertificate(OTHER_CERTIFICATE), ANOTHER_CERTIFICATE],
    ])('should be rejected %s as invalid_grant, and stay usable with its certificate', async (_name, headers, description) => {
      const { exchangeCode, refresh } = await provider();
      const [, issued] = await answerOf(await exchangeCode(withCertificate(RFC9440_CERTIFICATE)));

      const rejected = await answerOf(await refresh(headers, issued.refresh_token));
      const [status] = await answerOf(await refresh(withCertificate(RFC9440_CERTIFICATE), issued.refresh_token));

      expect(rejected).toEqual([400, { error: 'invalid_grant', error_description: description }]);
      expect(status).toBe(200);
    });
  });

  describe('called by itself', () => {
    const input = { clientCert: null, dpop: null };

    /** The refresh token store that holds the given record as refresh-1, and counts what it is asked for. */
    function storeOf(record: unknown) {
      return { refreshTokenStore: { get: vi.fn(async () => record) } } as unknown as Parameters<typeof validateCertificateGrantBinding>[0] & {
        refreshTokenStore: { get: ReturnType<typeof vi.fn> };
      };
    }

    it.each([
      ['the authorization_code grant', { grant_type: 'authorization_code', code: 'code-1', refresh_token: 'refresh-1' }],
      ['the refresh_token grant without a refresh token', { grant_type: 'refresh_token' }],
    ])('should not look a refresh token up for %s', async (_name, params) => {
      const deps = storeOf({ ...storedRefreshToken(), cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT } });

      await validateCertificateGrantBinding(deps, input, params, CLIENT_ID);

      expect(deps.refreshTokenStore.get).not.toHaveBeenCalled();
    });

    it('should accept a refresh token the store does not hold, for the grant validation to reject', async () => {
      const deps = storeOf(undefined);

      const outcome = await validateCertificateGrantBinding(deps, input, { grant_type: 'refresh_token', refresh_token: 'refresh-9' }, CLIENT_ID);

      expect(outcome).toBeUndefined();
      expect(deps.refreshTokenStore.get).toHaveBeenCalledWith('refresh-9');
    });

    it('should throw the 400 error of the token endpoint for a bound refresh token without its certificate', async () => {
      const deps = storeOf({ ...storedRefreshToken(), cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT } });

      const outcome = await validateCertificateGrantBinding(deps, input, { grant_type: 'refresh_token', refresh_token: 'refresh-1' }, CLIENT_ID).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(outcome).toBeInstanceOf(TokenEndpointError);
      expect((outcome as TokenEndpointError).response).toEqual({
        status: 400,
        body: { error: 'invalid_grant', error_description: NO_CERTIFICATE },
      });
    });
  });
});
