import type { TokenClientInfo } from '@maronn-openid-connect/core';
import { WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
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
} from '../../../../test-support/token.js';
import { WAG_RESOURCE, registerWagWidp, signWag } from '../../../../test-support/wag-draft-02.js';
import { createApp } from '../../../app.js';
import type { ClientRegistration } from '../../../config.js';
import { createClientKeyResolver, createClientResolver, registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { TokenEndpointError } from '../../../endpoints/token/response.js';
import { wagDraft02Config } from '../../wag-draft-02/config.js';
import { bindClientCertificate } from './bind-client-certificate.js';

const TOKEN_ENDPOINT = `${TEST_ISSUER}/token`;
// RFC 7636 §4.1 / §4.2: a 46-character verifier and its S256 challenge.
const CODE_VERIFIER = 'verifier-0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE_CHALLENGE = 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU';
const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };
/** The member a client registered for certificate-bound access tokens has (RFC 8705 §3.4). */
const CERTIFICATE_BOUND = { tlsClientCertificateBoundAccessTokens: true };
const wagDefaults = { ...wagDraft02Config };

interface TokenBody {
  access_token: string;
  token_type: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

/** The provider on an in-memory database, with the confidential client-1 registered and code-1 stored for it. */
async function provider(client: Partial<ClientRegistration> = {}) {
  const db = createEmptyDatabase();
  const stores = createProviderStores(db);
  await registerClient(db, confidentialClient({ grantTypes: ['authorization_code', 'refresh_token', 'client_credentials'], ...client }));
  await stores.authCodeStore.set(
    'code-1',
    storedAuthorizationCode({ scope: ['openid', 'offline_access'], codeChallenge: CODE_CHALLENGE, codeChallengeMethod: 'S256' }),
  );
  const app = createApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: stores,
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    config: { issuer: TEST_ISSUER },
  });
  const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
    app.request(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuthorization(CLIENT_ID, CLIENT_SECRET),
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    });
  const exchangeCode = (headers: Record<string, string> = {}) =>
    post({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER }, headers);
  return { app, stores, post, exchangeCode };
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, TokenBody]> {
  return [response.status, (await response.json()) as TokenBody];
}

/** A client as the token endpoint reads it, with the members a feature added. */
function tokenClientOf(members: Record<string, unknown> = {}): TokenClientInfo {
  return { clientId: CLIENT_ID, ...members } as unknown as TokenClientInfo;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  Object.assign(wagDraft02Config, wagDefaults);
  vi.useRealTimers();
});

describe('bindClientCertificate', () => {
  // RFC 8705 §3 / §3.1: the access token is bound to the certificate of the token request, with the x5t#S256 confirmation method.
  describe('a client registered for certificate-bound access tokens', () => {
    it('should issue an access token whose cnf is the x5t#S256 of the certificate of the request, as a Bearer token', async () => {
      const { stores, exchangeCode } = await provider(CERTIFICATE_BOUND);

      const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

      expect(status).toBe(200);
      expect(body.token_type).toBe('Bearer');
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
      expect(await stores.accessTokenStore.get(body.access_token)).toMatchObject({
        cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
        tokenType: 'Bearer',
      });
    });

    // The refresh token of a confidential client is bound to the client by its authentication, not to a certificate.
    // (The refresh token of a public client is bound: validate-certificate-grant-binding.test.ts.)
    it('should not bind the refresh token of a confidential client to the certificate', async () => {
      const { stores, exchangeCode } = await provider(CERTIFICATE_BOUND);

      const [, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));
      const refreshToken = await stores.refreshTokenStore.get(body.refresh_token as string);

      expect(refreshToken).toBeDefined();
      expect(refreshToken).not.toHaveProperty('cnf');
    });

    // RFC 8705 §3: the token of a refresh is bound to the certificate of the refresh request.
    it('should bind the access token of a refresh to the certificate of the refresh request', async () => {
      const { post, exchangeCode } = await provider(CERTIFICATE_BOUND);
      const [, issued] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

      const [status, body] = await answerOf(
        await post(
          { grant_type: 'refresh_token', refresh_token: issued.refresh_token as string },
          { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) },
        ),
      );

      expect(status).toBe(200);
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT });
    });

    // The block runs before every grant: the token of a grant a feature answers is bound too.
    it('should bind the access token of the client_credentials grant', async () => {
      const { stores, post } = await provider(CERTIFICATE_BOUND);

      const [status, body] = await answerOf(await post({ grant_type: 'client_credentials' }, CERTIFICATE_HEADER));

      expect(status).toBe(200);
      expect(body.token_type).toBe('Bearer');
      expect(await stores.accessTokenStore.get(body.access_token)).toMatchObject({
        cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
      });
    });

    // RFC 8705 §3.4: the client said it uses certificate-bound tokens; an unbound token is not issued.
    it.each([
      ['no Client-Cert header', {}],
      ['a Client-Cert header that is not a certificate in a Byte Sequence', { 'Client-Cert': RFC9440_CERTIFICATE }],
      ['an empty Client-Cert header', { 'Client-Cert': '' }],
    ])('should reject a token request with %s as invalid_request, and issue nothing', async (_name, headers) => {
      const { stores, exchangeCode } = await provider(CERTIFICATE_BOUND);

      const response = await exchangeCode(headers);

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await answerOf(response)).toEqual([
        400,
        { error: 'invalid_request', error_description: 'This client must present its client certificate with every token request' },
      ]);
      expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
    });

    // One token carries one binding: which one is decided by the registration.
    it.each([
      ['and no certificate', {}],
      ['and a certificate', CERTIFICATE_HEADER],
    ])('should reject a token request with a DPoP proof %s as invalid_request', async (_name, headers) => {
      const key = await dpopKey();
      const { exchangeCode } = await provider(CERTIFICATE_BOUND);
      const proof = await dpopProof(key, { htm: 'POST', htu: TOKEN_ENDPOINT });

      const [status, body] = await answerOf(await exchangeCode({ ...headers, DPoP: proof }));

      expect([status, body.error]).toEqual([400, 'invalid_request']);
      expect(body.error_description).toBe('This client is registered for certificate-bound access tokens and must not send a DPoP proof');
    });

    // The client is authenticated first: a wrong secret is the answer, not the missing certificate.
    it('should answer a failed client authentication before the missing certificate', async () => {
      const { exchangeCode } = await provider(CERTIFICATE_BOUND);

      const [status, body] = await answerOf(await exchangeCode({ Authorization: basicAuthorization(CLIENT_ID, 'wrong-secret') }));

      expect([status, body.error]).toEqual([401, 'invalid_client']);
    });

    // The block of the wag-draft-02 feature answers right after client authentication, before this step. Its
    // access token names the Agent, not the client that authenticated, so the registration of the client is not read.
    it.each([
      ['without a certificate', {}],
      ['with a certificate', CERTIFICATE_HEADER],
    ])('should leave a Workload Authorization Grant sent %s to its block, which issues an unbound token for the Agent', async (_name, headers) => {
      const { post } = await provider(CERTIFICATE_BOUND);
      const assertion = await signWag(await registerWagWidp());

      const response = await post({ grant_type: WAG_DRAFT_02_GRANT_TYPE, assertion, resource: WAG_RESOURCE }, headers);
      const [status, body] = await answerOf(response);

      expect([status, body.token_type]).toEqual([200, 'Bearer']);
      expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
      expect(decodeJwt(body.access_token).payload['client_id']).toBe('acme:agent/7f3d9as3');
    });
  });

  describe('a client that did not register certificate-bound access tokens', () => {
    it('should issue an unbound Bearer token to a request that presents a certificate', async () => {
      const { stores, exchangeCode } = await provider();

      const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

      expect(status).toBe(200);
      expect(body.token_type).toBe('Bearer');
      expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
      expect(await stores.accessTokenStore.get(body.access_token)).not.toHaveProperty('cnf');
    });

    // The certificate is used for nothing here; the DPoP proof binds the token.
    it('should bind the token of a request with a certificate and a DPoP proof to the DPoP key alone', async () => {
      const key = await dpopKey();
      const { exchangeCode } = await provider();
      const proof = await dpopProof(key, { htm: 'POST', htu: TOKEN_ENDPOINT });

      const [status, body] = await answerOf(await exchangeCode({ ...CERTIFICATE_HEADER, DPoP: proof }));

      expect(status).toBe(200);
      expect(body.token_type).toBe('DPoP');
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ jkt: key.jkt });
    });

    it('should issue an unbound Bearer token to a request without a certificate', async () => {
      const { exchangeCode } = await provider();

      const [status, body] = await answerOf(await exchangeCode());

      expect([status, body.token_type]).toEqual([200, 'Bearer']);
      expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
    });
  });

  // A statically registered client can name both bindings (POST /register refuses it): it gets no token.
  describe('a client registered for both certificate-bound and DPoP-bound access tokens', () => {
    const BOTH = { ...CERTIFICATE_BOUND, dpopBoundAccessTokens: true };

    it('should reject a request with a certificate and no DPoP proof', async () => {
      const { exchangeCode } = await provider(BOTH);

      const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

      expect([status, body.error]).toEqual([400, 'invalid_dpop_proof']);
    });

    it('should reject a request with a certificate and a DPoP proof', async () => {
      const key = await dpopKey();
      const { exchangeCode } = await provider(BOTH);
      const proof = await dpopProof(key, { htm: 'POST', htu: TOKEN_ENDPOINT });

      const [status, body] = await answerOf(await exchangeCode({ ...CERTIFICATE_HEADER, DPoP: proof }));

      expect([status, body.error]).toEqual([400, 'invalid_request']);
    });
  });

  describe('called by itself', () => {
    it('should give the binding of the certificate for a client whose registered metadata says certificate-bound', async () => {
      const client = tokenClientOf({ registrationMetadata: { tls_client_certificate_bound_access_tokens: true } });

      const binding = await bindClientCertificate({ clientCert: clientCertHeader(OTHER_CERTIFICATE), dpop: null }, client);

      expect(binding).toEqual({ cnf: { 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT }, tokenType: 'Bearer' });
    });

    // RFC 8705 §4: the refresh token of a public client is bound to the same certificate.
    it('should give a binding that binds the refresh token too for a public client', async () => {
      const client = tokenClientOf({ ...CERTIFICATE_BOUND, tokenEndpointAuthMethods: ['none'] });

      const binding = await bindClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, client);

      expect(binding).toEqual({
        cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
        tokenType: 'Bearer',
        refreshTokenCnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
      });
    });

    it.each([
      ['a client that registered no method (client_secret_basic)', {}],
      ['a client of private_key_jwt', { tokenEndpointAuthMethods: ['private_key_jwt'] }],
    ])('should give a binding that leaves the refresh token unbound for %s', async (_name, members) => {
      const client = tokenClientOf({ ...CERTIFICATE_BOUND, ...members });

      const binding = await bindClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, client);

      expect(binding).not.toHaveProperty('refreshTokenCnf');
    });

    it.each([
      ['a certificate', { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }],
      ['a certificate and a DPoP proof', { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: 'a.b.c' }],
      ['nothing', { clientCert: null, dpop: null }],
    ])('should give no binding for a client that did not register it, with %s', async (_name, input) => {
      expect(await bindClientCertificate(input, tokenClientOf())).toBeUndefined();
    });

    it('should give no binding for a public client that did not register it', async () => {
      const client = tokenClientOf({ tokenEndpointAuthMethods: ['none'] });

      expect(await bindClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, client)).toBeUndefined();
    });

    it('should throw the 400 error of the token endpoint for a registered client without a certificate', async () => {
      const outcome = await bindClientCertificate({ clientCert: null, dpop: null }, tokenClientOf(CERTIFICATE_BOUND)).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(outcome).toBeInstanceOf(TokenEndpointError);
      expect((outcome as TokenEndpointError).response.status).toBe(400);
    });
  });
});

// RFC 8705 §3.2: introspection reports the certificate the access token was bound to at the token endpoint.
describe('introspection of an access token bound to a certificate at the token endpoint', () => {
  it('should report the cnf x5t#S256 and the token_type Bearer of a certificate-bound access token', async () => {
    const { app, exchangeCode } = await provider(CERTIFICATE_BOUND);
    const [, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

    const response = await app.request(`${TEST_ISSUER}/introspect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuthorization(CLIENT_ID, CLIENT_SECRET),
      },
      body: new URLSearchParams({ token: body.access_token }).toString(),
    });

    expect(await response.json()).toMatchObject({
      active: true,
      token_type: 'Bearer',
      cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
    });
  });
});
