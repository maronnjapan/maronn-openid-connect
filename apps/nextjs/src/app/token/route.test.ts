import { signJwt, type AuthorizationCodeData, type Jwk } from '@maronn-openid-connect/core';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, formPost } from '../../test-support/context';
import { dpopKey, dpopProof } from '../../test-support/dpop';
import { decodeJwt } from '../../test-support/jwt';
import { rs256Key } from '../../test-support/keys';
import {
  OTHER_CERTIFICATE,
  OTHER_CERTIFICATE_THUMBPRINT,
  RFC9440_CERTIFICATE,
  RFC9440_CERTIFICATE_THUMBPRINT,
  clientCertHeader,
  pkiCertificateClient,
  selfSignedCertificateClient,
} from '../../test-support/mtls';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import * as certificateReader from '../_oidc-provider/features/mtls/certificate';
import { wagDraft02Config } from '../_oidc-provider/features/wag-draft-02/config';
import { options, stores } from '../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file, so every test
// stores an authorization code of its own. The last tests cover the
// (feature: wag-draft-02) blocks of the route, which answer before client
// authentication and right after it; the steps of the other grants are tested
// in apps/hono, whose step files are the same.

/** 2026-01-01T00:00:00Z in Unix seconds: the clock of the tests. */
const NOW = 1767225600;
const TOKEN_ENDPOINT = `${TEST_ISSUER}/token`;
const REDIRECT_URI = 'https://rp.example.com/callback';
const CLIENT_SECRET = 'token-route-secret-value';
/** A client registered for certificate-bound access tokens (RFC 8705 §3.4). */
const CERTIFICATE_BOUND_CLIENT = 'token-route-certificate-bound-client';
/** A client that registered no binding. */
const PLAIN_CLIENT = 'token-route-plain-client';
/** A public client (none) registered for certificate-bound access tokens, which may refresh (RFC 8705 §4). */
const PUBLIC_BOUND_CLIENT = 'token-route-public-certificate-bound-client';
/** A confidential client registered for certificate-bound access tokens, which may refresh. */
const REFRESHING_BOUND_CLIENT = 'token-route-refreshing-certificate-bound-client';
/** A client registered for self_signed_tls_client_auth with the certificate of RFC 9440 (RFC 8705 §2.2). */
const SELF_SIGNED_CLIENT = 'token-route-self-signed-client';
/** The same, also registered for certificate-bound access tokens. */
const SELF_SIGNED_BOUND_CLIENT = 'token-route-self-signed-bound-client';
/** A client registered for tls_client_auth with a dNSName of OTHER_CERTIFICATE as its subject (RFC 8705 §2.1). */
const PKI_CLIENT = 'token-route-pki-client';
/** The same with a URI as its subject, also registered for certificate-bound access tokens. */
const PKI_BOUND_CLIENT = 'token-route-pki-bound-client';
/** A client registered for tls_client_auth with a subject OTHER_CERTIFICATE does not have. */
const PKI_OTHER_SUBJECT_CLIENT = 'token-route-pki-other-subject-client';
// RFC 7636 §4.1 / §4.2: a 46-character verifier and its S256 challenge.
const CODE_VERIFIER = 'verifier-0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE_CHALLENGE = 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU';

/** The jwt-bearer grant type (RFC 7523 §2.1), which a Workload Authorization Grant is presented with. */
const JWT_BEARER = 'urn:ietf:params:oauth:grant-type:jwt-bearer';
const WIDP = 'https://acme.agents.platform.example';
const RESOURCE = 'https://tickets.saas.example';
/** A client that authenticates with a secret, for a Workload Authorization Grant sent with client credentials. */
const CLIENT_ID = 'token-route-client';
const wagDefaults = { ...wagDraft02Config };

interface TokenBody {
  access_token: string;
  token_type: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

beforeAll(async () => {
  for (const [clientId, members] of [
    [CERTIFICATE_BOUND_CLIENT, { tlsClientCertificateBoundAccessTokens: true }],
    [PLAIN_CLIENT, {}],
  ] as const) {
    await registerClient(createDatabase(), {
      clientId,
      clientSecret: CLIENT_SECRET,
      redirectUris: [REDIRECT_URI],
      grantTypes: ['authorization_code'],
      tokenEndpointAuthMethods: ['client_secret_basic'],
      ...members,
    });
  }
  for (const [clientId, members] of [
    [SELF_SIGNED_CLIENT, {}],
    [SELF_SIGNED_BOUND_CLIENT, { tlsClientCertificateBoundAccessTokens: true }],
  ] as const) {
    await registerClient(
      createDatabase(),
      selfSignedCertificateClient([RFC9440_CERTIFICATE], {
        clientId,
        redirectUris: [REDIRECT_URI],
        grantTypes: ['authorization_code'],
        ...members,
      }),
    );
  }
});

beforeAll(async () => {
  const refreshing = {
    redirectUris: [REDIRECT_URI],
    grantTypes: ['authorization_code', 'refresh_token'],
    tlsClientCertificateBoundAccessTokens: true,
  };
  await registerClient(createDatabase(), { ...refreshing, clientId: PUBLIC_BOUND_CLIENT, tokenEndpointAuthMethods: ['none'] });
  await registerClient(createDatabase(), {
    ...refreshing,
    clientId: REFRESHING_BOUND_CLIENT,
    clientSecret: CLIENT_SECRET,
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
});

beforeAll(async () => {
  for (const [clientId, subject, members] of [
    [PKI_CLIENT, { tlsClientAuthSanDns: 'client.example.com' }, {}],
    [PKI_BOUND_CLIENT, { tlsClientAuthSanUri: 'https://client.example.com/id' }, { tlsClientCertificateBoundAccessTokens: true }],
    [PKI_OTHER_SUBJECT_CLIENT, { tlsClientAuthSanDns: 'other.example.com' }, {}],
  ] as const) {
    await registerClient(
      createDatabase(),
      pkiCertificateClient(subject, { clientId, redirectUris: [REDIRECT_URI], grantTypes: ['authorization_code'], ...members }),
    );
  }
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

beforeAll(async () => {
  await registerClient(createDatabase(), {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: [],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
});

afterEach(() => {
  Object.assign(wagDraft02Config, wagDefaults);
});

/** Register the Workload Identity Provider and return an assertion it signed for one Agent (WAG draft-02 §5.1). */
async function wagOf(claims: Record<string, unknown> = {}, typ = 'oauth-wag+jwt'): Promise<string> {
  const key = await rs256Key('widp-key');
  wagDraft02Config.registrations = [
    {
      id: 'acme',
      issuer: WIDP,
      jwks: { keys: [{ ...(key.publicJwk as Jwk), kid: key.keyId }] },
      permissions: () => ({ scopes: ['tickets:read'], resources: [RESOURCE] }),
    },
  ];
  const now = Math.floor(Date.now() / 1000);
  return signJwt(
    { alg: 'RS256', kid: key.keyId, typ },
    {
      iss: WIDP,
      sub: 'agent/7f3d9as3',
      nickname: 'Database Migration helper',
      aud: TEST_ISSUER,
      exp: now + 300,
      iat: now,
      jti: crypto.randomUUID(),
      scope: 'tickets:read',
      ...claims,
    },
    key.privateKey,
  );
}

let sequence = 0;

/** Store an authorization code of its own for the client, of the scope (openid unless given), and return it. */
async function storedCode(clientId: string, scope: string[] = ['openid']): Promise<string> {
  sequence += 1;
  const code = `token-route-code-${sequence}`;
  // The record as the consent route stores it: core's AuthorizationCodeData, with the user and the time of the authentication.
  const issued: AuthorizationCodeData = {
    code,
    grantId: `token-route-grant-${sequence}`,
    clientId,
    redirectUri: REDIRECT_URI,
    redirectUriExplicit: true,
    scope,
    subject: 'token-route-alice',
    used: false,
    expiresAt: NOW + 300,
    authTime: NOW - 600,
    codeChallenge: CODE_CHALLENGE,
    codeChallengeMethod: 'S256',
  };
  await stores.authCodeStore.set(code, issued);
  return code;
}

/** The token request that redeems a new code of the client, which authenticates with its secret, with the headers. */
async function codeRequest(clientId: string, headers: Record<string, string> = {}): Promise<Request> {
  return formPost(
    '/token',
    { grant_type: 'authorization_code', code: await storedCode(clientId), redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER },
    { Authorization: `Basic ${btoa(`${clientId}:${CLIENT_SECRET}`)}`, ...headers },
  );
}

/** The token request that redeems a new code of the client, which names itself with client_id only, with the headers. */
async function certificateCodeRequest(clientId: string, headers: Record<string, string> = {}): Promise<Request> {
  return formPost(
    '/token',
    {
      grant_type: 'authorization_code',
      code: await storedCode(clientId),
      redirect_uri: REDIRECT_URI,
      code_verifier: CODE_VERIFIER,
      client_id: clientId,
    },
    headers,
  );
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, TokenBody]> {
  return [response.status, (await response.json()) as TokenBody];
}

/**
 * The refresh token the token endpoint issues to the client for a new code
 * of the offline_access scope, redeemed with the headers. A confidential
 * client adds its Authorization header; a public one names itself with
 * client_id only.
 */
async function issuedRefreshToken(clientId: string, headers: Record<string, string>): Promise<string> {
  const request = formPost(
    '/token',
    {
      grant_type: 'authorization_code',
      code: await storedCode(clientId, ['openid', 'offline_access']),
      redirect_uri: REDIRECT_URI,
      code_verifier: CODE_VERIFIER,
      client_id: clientId,
    },
    headers,
  );
  const [, body] = await answerOf(await POST(request));
  return body.refresh_token as string;
}

/** The token request of the client that presents the refresh token, with the headers. */
function refreshRequest(clientId: string, refreshToken: string, headers: Record<string, string> = {}): Request {
  return formPost('/token', { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId }, headers);
}

// RFC 8705 §3 / §3.1 / §3.4: the (feature: mtls) block binds the tokens of a client registered for it to its certificate.
describe('POST /token of a client registered for certificate-bound access tokens', () => {
  it('should issue a Bearer access token whose cnf is the x5t#S256 of the certificate of the request', async () => {
    const request = await codeRequest(CERTIFICATE_BOUND_CLIENT, { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) });

    const [status, body] = await answerOf(await POST(request));

    expect(status).toBe(200);
    expect(body.token_type).toBe('Bearer');
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
    expect(await stores.accessTokenStore.get(body.access_token)).toMatchObject({
      cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
    });
  });

  it('should reject a request without a client certificate as invalid_request', async () => {
    const [status, body] = await answerOf(await POST(await codeRequest(CERTIFICATE_BOUND_CLIENT)));

    expect([status, body.error]).toEqual([400, 'invalid_request']);
  });

  it('should reject a request with a DPoP proof as invalid_request', async () => {
    const proof = await dpopProof(await dpopKey(), { htm: 'POST', htu: TOKEN_ENDPOINT });
    const request = await codeRequest(CERTIFICATE_BOUND_CLIENT, { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE), DPoP: proof });

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.error]).toEqual([400, 'invalid_request']);
  });

  // The (feature: wag-draft-02) block answers right after client authentication, before the (feature: mtls)
  // blocks. Its access token names the Agent, not the client that authenticated, so the registration is not read.
  it('should leave a Workload Authorization Grant sent without a certificate to its block, which issues an unbound token for the Agent', async () => {
    const assertion = await wagOf();
    const request = formPost(
      '/token',
      { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
      { Authorization: `Basic ${btoa(`${CERTIFICATE_BOUND_CLIENT}:${CLIENT_SECRET}`)}` },
    );

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
    expect(decodeJwt(body.access_token).payload['client_id']).toBe('acme:agent/7f3d9as3');
  });
});

// RFC 8705 §4: the (feature: mtls) blocks bind the refresh token of a public client to its certificate, and check the binding when it is presented.
describe('POST /token of a public client registered for certificate-bound access tokens', () => {
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  it('should store the refresh token it issues with the cnf x5t#S256 of the certificate of the request', async () => {
    const refreshToken = await issuedRefreshToken(PUBLIC_BOUND_CLIENT, CERTIFICATE_HEADER);

    expect(await stores.refreshTokenStore.get(refreshToken)).toMatchObject({ cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT } });
  });

  it('should refresh with the same certificate, and bind the access token and the rotated refresh token to it', async () => {
    const refreshToken = await issuedRefreshToken(PUBLIC_BOUND_CLIENT, CERTIFICATE_HEADER);

    const [status, body] = await answerOf(await POST(refreshRequest(PUBLIC_BOUND_CLIENT, refreshToken, CERTIFICATE_HEADER)));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
    expect(await stores.refreshTokenStore.get(body.refresh_token as string)).toMatchObject({
      cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT },
    });
  });

  // The block that checks the refresh token runs before the one that rejects a certificate-bound client without a certificate (invalid_request).
  it.each([
    ['without a certificate', {}, 'The refresh token is bound to a client certificate, but no client certificate was presented'],
    ['with another certificate', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }, 'The refresh token is bound to a different client certificate'],
  ])('should reject a refresh %s as invalid_grant, and leave the refresh token unused', async (_name, headers, description) => {
    const refreshToken = await issuedRefreshToken(PUBLIC_BOUND_CLIENT, CERTIFICATE_HEADER);

    const response = await POST(refreshRequest(PUBLIC_BOUND_CLIENT, refreshToken, headers));

    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await answerOf(response)).toEqual([400, { error: 'invalid_grant', error_description: description }]);
    expect((await stores.refreshTokenStore.get(refreshToken))?.used).toBe(false);
  });
});

// The refresh token of a confidential client is bound to the client by its authentication, not to a certificate.
describe('POST /token of a confidential client registered for certificate-bound access tokens', () => {
  const AUTHORIZATION = { Authorization: `Basic ${btoa(`${REFRESHING_BOUND_CLIENT}:${CLIENT_SECRET}`)}` };

  it('should store the refresh token it issues without a cnf', async () => {
    const refreshToken = await issuedRefreshToken(REFRESHING_BOUND_CLIENT, {
      ...AUTHORIZATION,
      'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE),
    });

    const stored = await stores.refreshTokenStore.get(refreshToken);

    expect(stored).toBeDefined();
    expect(stored).not.toHaveProperty('cnf');
  });

  it('should refresh with another certificate, and bind the access token to that certificate', async () => {
    const refreshToken = await issuedRefreshToken(REFRESHING_BOUND_CLIENT, {
      ...AUTHORIZATION,
      'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE),
    });
    const request = refreshRequest(REFRESHING_BOUND_CLIENT, refreshToken, {
      ...AUTHORIZATION,
      'Client-Cert': clientCertHeader(OTHER_CERTIFICATE),
    });

    const [status, body] = await answerOf(await POST(request));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT });
  });
});

describe('POST /token of a client that registered no binding', () => {
  it('should issue an unbound Bearer token to a request that presents a certificate', async () => {
    const request = await codeRequest(PLAIN_CLIENT, { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) });

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  it('should bind the token of a request with a certificate and a DPoP proof to the DPoP key alone', async () => {
    const key = await dpopKey();
    const proof = await dpopProof(key, { htm: 'POST', htu: TOKEN_ENDPOINT });
    const request = await codeRequest(PLAIN_CLIENT, { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE), DPoP: proof });

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.token_type]).toEqual([200, 'DPoP']);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ jkt: key.jkt });
  });
});

// FAPI 2.0 Security Profile §5.3.2.1: "shall only issue sender-constrained access tokens".
// dependencies() (provider.ts) reads the settings of options for each request, so a test sets the setting there.
describe('POST /token when only sender-constrained access tokens are issued', () => {
  const settings = options.config;

  beforeEach(() => {
    options.config = { ...settings, requireSenderConstrainedAccessTokens: true };
  });

  afterEach(() => {
    options.config = settings;
  });

  it('should reject a request that binds its tokens to nothing as invalid_request', async () => {
    const [status, body] = await answerOf(await POST(await codeRequest(PLAIN_CLIENT)));

    expect([status, body.error]).toEqual([400, 'invalid_request']);
  });

  it('should reject a request with a certificate from a client that did not register certificate-bound access tokens', async () => {
    const request = await codeRequest(PLAIN_CLIENT, { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) });

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.error]).toEqual([400, 'invalid_request']);
  });

  it('should issue a DPoP-bound access token to a request with a DPoP proof', async () => {
    const key = await dpopKey();
    const request = await codeRequest(PLAIN_CLIENT, { DPoP: await dpopProof(key, { htm: 'POST', htu: TOKEN_ENDPOINT }) });

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.token_type]).toEqual([200, 'DPoP']);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ jkt: key.jkt });
  });

  it('should issue a certificate-bound access token to a client registered for certificate-bound access tokens', async () => {
    const request = await codeRequest(CERTIFICATE_BOUND_CLIENT, { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) });

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
  });

  // The (feature: wag-draft-02) blocks answer before [require-sender-constraint], with an access token that is
  // always a Bearer token: they read the same setting and refuse the grant.
  it('should reject a Workload Authorization Grant sent without client authentication as invalid_request', async () => {
    const assertion = await wagOf();

    const [status, body] = await answerOf(await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE })));

    expect([status, body.error]).toEqual([400, 'invalid_request']);
    expect(body.error_description).toBe(
      'An administrator of the authorization server must act: this authorization server issues only sender-constrained access tokens, and the access token of a Workload Authorization Grant is a Bearer token',
    );
  });

  it('should reject a Workload Authorization Grant sent with valid client credentials as invalid_request', async () => {
    const assertion = await wagOf();
    const request = formPost(
      '/token',
      { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
      { Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}` },
    );

    const [status, body] = await answerOf(await POST(request));

    expect([status, body.error]).toEqual([400, 'invalid_request']);
  });
});

// RFC 8705 §2 / §2.2: the (feature: mtls) block before client authentication authenticates a client by its certificate.
describe('POST /token of a client registered for self_signed_tls_client_auth', () => {
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  it('should exchange the code of a client that presents its registered certificate, without binding the token', async () => {
    const [status, body] = await answerOf(await POST(await certificateCodeRequest(SELF_SIGNED_CLIENT, CERTIFICATE_HEADER)));

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload['client_id']).toBe(SELF_SIGNED_CLIENT);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  // RFC 8705 §3: the certificate that authenticated the client is the one its token is bound to.
  it('should bind the token to the certificate of a client also registered for certificate-bound access tokens', async () => {
    const [status, body] = await answerOf(await POST(await certificateCodeRequest(SELF_SIGNED_BOUND_CLIENT, CERTIFICATE_HEADER)));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
  });

  // RFC 6749 §5.2: a client that fails to authenticate is answered with invalid_client.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s', async (_name, headers) => {
    const [status, body] = await answerOf(await POST(await certificateCodeRequest(SELF_SIGNED_CLIENT, headers)));

    expect([status, body.error]).toEqual([401, 'invalid_client']);
  });

  // RFC 6749 §2.1: a certificate does not authenticate a client that registered another method.
  it('should answer 401 invalid_client to a client_secret_basic client that presents only a certificate', async () => {
    const [status, body] = await answerOf(await POST(await certificateCodeRequest(PLAIN_CLIENT, CERTIFICATE_HEADER)));

    expect([status, body.error]).toEqual([401, 'invalid_client']);
  });
});

// RFC 8705 §2 / §2.1: the same block authenticates a client of tls_client_auth by the subject of a validated certificate.
describe('POST /token of a client registered for tls_client_auth', () => {
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) };

  /**
   * Stand in for a TLS terminator that validates the chain of every client
   * certificate: readClientCertificate() says chainVerified true, as a
   * project that uses tls_client_auth changes it to.
   */
  function validateEveryChain(): void {
    const read = certificateReader.readClientCertificate;
    vi.spyOn(certificateReader, 'readClientCertificate').mockImplementation(async (input) => {
      const certificate = await read(input);
      return certificate === undefined ? undefined : { ...certificate, chainVerified: true };
    });
  }

  it('should exchange the code of a client whose registered subject is a name of the validated certificate, without binding the token', async () => {
    validateEveryChain();

    const [status, body] = await answerOf(await POST(await certificateCodeRequest(PKI_CLIENT, CERTIFICATE_HEADER)));

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload['client_id']).toBe(PKI_CLIENT);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  // RFC 8705 §2.1: the method relies on a validated chain. The reader of the Client-Cert header never says the chain was validated.
  it('should answer 401 invalid_client as generated, although the certificate has the registered subject', async () => {
    const [status, body] = await answerOf(await POST(await certificateCodeRequest(PKI_CLIENT, CERTIFICATE_HEADER)));

    expect([status, body.error]).toEqual([401, 'invalid_client']);
  });

  it.each([
    ['whose validated certificate does not have the registered subject', PKI_OTHER_SUBJECT_CLIENT, CERTIFICATE_HEADER],
    ['that presents no certificate', PKI_CLIENT, {}],
  ])('should answer 401 invalid_client to a client %s', async (_name, clientId, headers) => {
    validateEveryChain();

    const [status, body] = await answerOf(await POST(await certificateCodeRequest(clientId, headers)));

    expect([status, body.error]).toEqual([401, 'invalid_client']);
  });

  // RFC 8705 §3: the certificate that authenticated the client is the one its token is bound to.
  it('should bind the token to the certificate of a client also registered for certificate-bound access tokens', async () => {
    validateEveryChain();

    const [status, body] = await answerOf(await POST(await certificateCodeRequest(PKI_BOUND_CLIENT, CERTIFICATE_HEADER)));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT });
  });
});

describe('POST /token', () => {
  // WAG draft-02 §5: the wag-draft-02 feature answers the jwt-bearer grant of a Workload
  // Authorization Grant before client authentication, and right after it for a request that
  // presents client credentials.
  describe('jwt-bearer grant of a Workload Authorization Grant (wag-draft-02)', () => {
    // WAG draft-02 §5: the Agent MAY make the token request without client authentication.
    it('should answer an access token for the Agent to a request without client authentication', async () => {
      const assertion = await wagOf();

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE }));
      const { access_token: accessToken, expires_in: expiresIn, ...body } = (await response.json()) as {
        access_token: string;
        expires_in: number;
      };

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      // WAG draft-02 §5: no refresh token, and a token that does not outlive the assertion.
      expect(body).toEqual({ token_type: 'Bearer', scope: 'tickets:read' });
      expect(expiresIn).toBeLessThanOrEqual(360);
      expect(decodeJwt(accessToken).payload).toMatchObject({
        iss: TEST_ISSUER,
        sub: 'acme:agent/7f3d9as3',
        client_id: 'acme:agent/7f3d9as3',
        aud: [RESOURCE],
        scope: 'tickets:read',
      });
      expect(decodeJwt(accessToken).payload).not.toHaveProperty('nickname');
      expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({
        sub: 'acme:agent/7f3d9as3',
        clientId: 'acme:agent/7f3d9as3',
        audience: [RESOURCE],
      });
    });

    // WAG draft-02 §6.1 / §7: an assertion that matches no registration is rejected; an administrator must act.
    it('should answer invalid_grant in the OAuth error format to an assertion of an issuer that is not registered', async () => {
      const assertion = await wagOf({ iss: 'https://unknown.platform.example' });

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE }));

      expect(response.status).toBe(400);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await response.json()).toEqual({
        error: 'invalid_grant',
        error_description:
          'An administrator of the authorization server must act: no Workload Identity Provider registration matches the assertion',
      });
    });

    // WAG draft-02 §5 / §7: a request that lacks resource is refused with invalid_target.
    it('should answer invalid_target to a request without a resource', async () => {
      const assertion = await wagOf();

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion }));

      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_target');
    });

    // RFC 7523 §3.1: client credentials that are present MUST be validated.
    it('should answer 401 invalid_client to a Workload Authorization Grant sent with credentials of an unknown client', async () => {
      const assertion = await wagOf();

      const response = await POST(
        formPost(
          '/token',
          { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
          { Authorization: `Basic ${btoa('token-route-unknown-client:secret')}` },
        ),
      );

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });

    // WAG draft-02 §4 / §5: the token names the Agent, not the client that authenticated. The grant types the
    // client registered are not consulted: no client is registered per Agent.
    it('should answer an access token for the Agent to a Workload Authorization Grant sent with valid client credentials', async () => {
      const assertion = await wagOf();

      const response = await POST(
        formPost(
          '/token',
          { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
          { Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}` },
        ),
      );
      const { access_token: accessToken, token_type: tokenType } = (await response.json()) as {
        access_token: string;
        token_type: string;
      };

      expect(response.status).toBe(200);
      expect(tokenType).toBe('Bearer');
      expect(decodeJwt(accessToken).payload).toMatchObject({ sub: 'acme:agent/7f3d9as3', client_id: 'acme:agent/7f3d9as3' });
    });

    it('should answer 401 invalid_client to a Workload Authorization Grant sent with a wrong client secret', async () => {
      const assertion = await wagOf();

      const response = await POST(
        formPost(
          '/token',
          { grant_type: JWT_BEARER, assertion, resource: RESOURCE },
          { Authorization: `Basic ${btoa(`${CLIENT_ID}:wrong-secret`)}` },
        ),
      );

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });

    // The ID-JAG uses the same grant type: its assertion goes on to client authentication and the id-jag feature.
    it('should leave a jwt-bearer assertion of another typ to client authentication and the id-jag feature', async () => {
      const assertion = await wagOf({}, 'oauth-id-jag+jwt');

      const response = await POST(formPost('/token', { grant_type: JWT_BEARER, assertion, resource: RESOURCE }));

      expect(response.status).toBe(401);
      expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    });
  });
});
