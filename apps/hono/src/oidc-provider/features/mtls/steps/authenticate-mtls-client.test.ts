import { WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, formPost, providerDependencies } from '../../../../test-support/context.js';
import { providerApp } from '../../../../test-support/feature-endpoints.js';
import {
  OTHER_CERTIFICATE,
  OTHER_CERTIFICATE_THUMBPRINT,
  PKI_CERTIFICATE_CLIENT_ID,
  RFC9440_CERTIFICATE,
  RFC9440_CERTIFICATE_THUMBPRINT,
  SELF_SIGNED_CERTIFICATE_CLIENT_ID,
  clientCertHeader,
  pkiCertificateClient,
  selfSignedCertificateClient,
} from '../../../../test-support/mtls.js';
import { NOW, REDIRECT_URI, basicAuthorization, decodeJwt, storedAuthorizationCode } from '../../../../test-support/token.js';
import { WAG_RESOURCE, registerWagWidp, signWag } from '../../../../test-support/wag-draft-02.js';
import type { ClientRegistration } from '../../../config.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { wagDraft02Config } from '../../wag-draft-02/config.js';
import * as certificateReader from '../certificate.js';
import { authenticateMtlsTokenClient } from './authenticate-mtls-client.js';

// RFC 7636 §4.1 / §4.2: a 46-character verifier and its S256 challenge.
const CODE_VERIFIER = 'verifier-0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE_CHALLENGE = 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU';
const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

interface TokenBody {
  access_token: string;
  token_type: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

/**
 * The provider on an in-memory database, with a client registered for
 * self_signed_tls_client_auth with the certificate of RFC 9440, and code-1
 * stored for it.
 */
async function providerWithCertificateClient(client: Partial<ClientRegistration> = {}) {
  const db = createEmptyDatabase();
  await registerClient(
    db,
    selfSignedCertificateClient([RFC9440_CERTIFICATE], {
      redirectUris: [REDIRECT_URI],
      grantTypes: ['authorization_code', 'refresh_token', 'client_credentials'],
      ...client,
    }),
  );
  const { app, stores } = await providerApp(db);
  await stores.authCodeStore.set(
    'code-1',
    storedAuthorizationCode({
      clientId: SELF_SIGNED_CERTIFICATE_CLIENT_ID,
      scope: ['openid', 'offline_access'],
      codeChallenge: CODE_CHALLENGE,
      codeChallengeMethod: 'S256',
    }),
  );
  const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
    app.request(formPost('/token', fields, headers));
  const exchangeCode = (headers: Record<string, string> = {}, fields: Record<string, string> = {}) =>
    post(
      {
        grant_type: 'authorization_code',
        code: 'code-1',
        redirect_uri: REDIRECT_URI,
        code_verifier: CODE_VERIFIER,
        client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID,
        ...fields,
      },
      headers,
    );
  return { app, stores, post, exchangeCode };
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, TokenBody]> {
  return [response.status, (await response.json()) as TokenBody];
}

describe('authenticateMtlsTokenClient', () => {
  // RFC 8705 §2.2: the presented certificate is one of the certificates the client registered.
  it('should authenticate a self_signed_tls_client_auth client that presents its registered certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsTokenClient(
      deps,
      { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null },
      { client_id: client.clientId },
    );

    expect(mutualTls).toEqual({ clientId: client.clientId, method: 'self_signed_tls_client_auth' });
  });

  it('should give no authentication when the client presents a certificate it did not register', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsTokenClient(
      deps,
      { clientCert: clientCertHeader(OTHER_CERTIFICATE), dpop: null },
      { client_id: client.clientId },
    );

    expect(mutualTls).toBeUndefined();
  });

  it('should give no authentication when the request has no client certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsTokenClient(deps, { clientCert: null, dpop: null }, { client_id: client.clientId });

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2: the client names itself with client_id.
  it('should give no authentication when the request has no client_id', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsTokenClient(deps, { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, {});

    expect(mutualTls).toBeUndefined();
  });
});

describe('POST /token with self_signed_tls_client_auth', () => {
  const wagDefaults = { ...wagDraft02Config };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW * 1000);
  });

  afterEach(() => {
    Object.assign(wagDraft02Config, wagDefaults);
    vi.useRealTimers();
  });

  // RFC 8705 §2 / §2.2: the certificate of the request authenticates the client named by client_id.
  it('should exchange the code of a client that presents its registered certificate', async () => {
    const { stores, exchangeCode } = await providerWithCertificateClient();

    const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['client_id']).toBe(SELF_SIGNED_CERTIFICATE_CLIENT_ID);
    expect(await stores.refreshTokenStore.get(body.refresh_token as string)).toMatchObject({
      clientId: SELF_SIGNED_CERTIFICATE_CLIENT_ID,
    });
  });

  // RFC 8705 §2: authenticating with a certificate does not bind the token to it; the client metadata of §3.4 does.
  it('should issue a token that is not bound to the certificate when the client did not register certificate-bound access tokens', async () => {
    const { exchangeCode } = await providerWithCertificateClient();

    const [, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

    expect(body.token_type).toBe('Bearer');
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  // RFC 8705 §3: a client of mutual TLS registered for certificate-bound access tokens gets its token bound to the same certificate.
  it('should bind the token to the certificate that authenticated a client registered for certificate-bound access tokens', async () => {
    const { exchangeCode } = await providerWithCertificateClient({ tlsClientCertificateBoundAccessTokens: true });

    const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
  });

  // RFC 6749 §5.2: a client that fails to authenticate is answered with invalid_client.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
    ['with a Client-Cert header that is not a certificate', { 'Client-Cert': ':bm90IGEgY2VydGlmaWNhdGU=:' }],
  ])('should answer invalid_client to a request %s, and keep the code unused', async (_name, headers) => {
    const { stores, exchangeCode } = await providerWithCertificateClient();

    const [status, body] = await answerOf(await exchangeCode(headers));

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
    expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
  });

  // The first block of the wag-draft-02 feature answers before this step: it takes a Basic header, a
  // client_secret or a client_assertion as client credentials, and a client certificate as none. So the
  // certificate of a Workload Authorization Grant is compared with no registration, as generated.
  it('should leave a Workload Authorization Grant with a certificate the client did not register to the block of wag-draft-02, which redeems it', async () => {
    const { post } = await providerWithCertificateClient();
    const assertion = await signWag(await registerWagWidp());

    const response = await post(
      { grant_type: WAG_DRAFT_02_GRANT_TYPE, assertion, resource: WAG_RESOURCE, client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID },
      { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) },
    );
    const [status, body] = await answerOf(response);

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload['client_id']).toBe('acme:agent/7f3d9as3');
  });

  // RFC 8705 §2: the client names itself with client_id; the certificate alone names no client.
  it('should answer invalid_client to a request with the certificate and no client_id', async () => {
    const { post } = await providerWithCertificateClient();

    const [status, body] = await answerOf(
      await post(
        { grant_type: 'authorization_code', code: 'code-1', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER },
        CERTIFICATE_HEADER,
      ),
    );

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
  });

  // RFC 6749 §2.3: the client uses one authentication method per request; a secret it never registered does not authenticate it.
  it('should answer invalid_client to a client that sends a client_secret with its certificate', async () => {
    const { exchangeCode } = await providerWithCertificateClient();

    const [status, body] = await answerOf(await exchangeCode(CERTIFICATE_HEADER, { client_secret: 'a-secret' }));

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
  });

  // RFC 8705 §2.2: the certificate is compared with the certificates of the client named by client_id only.
  it('should answer invalid_client when the certificate is registered by another client', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE], { clientId: 'client-a', grantTypes: ['client_credentials'] }));
    await registerClient(db, selfSignedCertificateClient([OTHER_CERTIFICATE], { clientId: 'client-b', grantTypes: ['client_credentials'] }));
    const { app } = await providerApp(db);

    const [status, body] = await answerOf(
      await app.request(formPost('/token', { grant_type: 'client_credentials', client_id: 'client-b' }, CERTIFICATE_HEADER)),
    );

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
  });

  // RFC 6749 §4.4: the client credentials grant needs an authenticated client, which the certificate gives.
  it('should issue a token of the client credentials grant to a client that presents its registered certificate', async () => {
    const { post } = await providerWithCertificateClient();

    const [status, body] = await answerOf(
      await post({ grant_type: 'client_credentials', client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID }, CERTIFICATE_HEADER),
    );

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['iss']).toBe(TEST_ISSUER);
  });

  // RFC 6749 §6: the refresh token of a confidential client is used with the authentication of the client.
  it('should refresh with the certificate, and answer invalid_client to a refresh without it', async () => {
    const { post, exchangeCode } = await providerWithCertificateClient();
    const [, issued] = await answerOf(await exchangeCode(CERTIFICATE_HEADER));
    const refresh = { grant_type: 'refresh_token', refresh_token: issued.refresh_token as string, client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID };

    const [rejectedStatus, rejected] = await answerOf(await post(refresh));
    const [status, body] = await answerOf(await post(refresh, CERTIFICATE_HEADER));

    expect([rejectedStatus, rejected.error]).toEqual([401, 'invalid_client']);
    expect(status).toBe(200);
    expect(body.access_token).toBeDefined();
  });

  // RFC 6749 §2.3.1: a client registered for a secret keeps authenticating with it, whatever certificate the connection has.
  it('should authenticate a client_secret_basic client with its secret when the request also has a certificate', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, {
      clientId: 'secret-client',
      clientSecret: 'secret-client-secret',
      redirectUris: [REDIRECT_URI],
      grantTypes: ['client_credentials'],
      tokenEndpointAuthMethods: ['client_secret_basic'],
    });
    const { app } = await providerApp(db);

    const [status] = await answerOf(
      await app.request(
        formPost(
          '/token',
          { grant_type: 'client_credentials' },
          { ...CERTIFICATE_HEADER, Authorization: basicAuthorization('secret-client', 'secret-client-secret') },
        ),
      ),
    );

    expect(status).toBe(200);
  });

  // RFC 6749 §2.1: a certificate does not authenticate a client that registered another method.
  it('should answer invalid_client to a client_secret_basic client that presents only a certificate', async () => {
    const db = createEmptyDatabase();
    await registerClient(db, {
      clientId: 'secret-client',
      clientSecret: 'secret-client-secret',
      redirectUris: [REDIRECT_URI],
      grantTypes: ['client_credentials'],
      tokenEndpointAuthMethods: ['client_secret_basic'],
    });
    const { app } = await providerApp(db);

    const [status, body] = await answerOf(
      await app.request(formPost('/token', { grant_type: 'client_credentials', client_id: 'secret-client' }, CERTIFICATE_HEADER)),
    );

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
  });
});

describe('POST /token with tls_client_auth', () => {
  const OTHER_CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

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

  /**
   * The provider on an in-memory database, with a client registered for
   * tls_client_auth with the subject given, and code-1 stored for it.
   */
  async function providerWithPkiClient(subject: Partial<ClientRegistration>, client: Partial<ClientRegistration> = {}) {
    const db = createEmptyDatabase();
    await registerClient(db, pkiCertificateClient(subject, { redirectUris: [REDIRECT_URI], ...client }));
    const { app, stores } = await providerApp(db);
    await stores.authCodeStore.set(
      'code-1',
      storedAuthorizationCode({
        clientId: PKI_CERTIFICATE_CLIENT_ID,
        scope: ['openid'],
        codeChallenge: CODE_CHALLENGE,
        codeChallengeMethod: 'S256',
      }),
    );
    const exchangeCode = (headers: Record<string, string> = {}) =>
      app.request(
        formPost(
          '/token',
          {
            grant_type: 'authorization_code',
            code: 'code-1',
            redirect_uri: REDIRECT_URI,
            code_verifier: CODE_VERIFIER,
            client_id: PKI_CERTIFICATE_CLIENT_ID,
          },
          headers,
        ),
      );
    return { stores, exchangeCode };
  }

  // RFC 8705 §2.1: the subject of a certificate with a validated chain authenticates the client named by client_id.
  it('should exchange the code of a client whose registered subject is a name of the validated certificate', async () => {
    validateEveryChain();
    const { exchangeCode } = await providerWithPkiClient({ tlsClientAuthSanDns: 'client.example.com' });

    const [status, body] = await answerOf(await exchangeCode(OTHER_CERTIFICATE_HEADER));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['client_id']).toBe(PKI_CERTIFICATE_CLIENT_ID);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  // RFC 8705 §2.1: the method relies on a validated chain. The reader of the Client-Cert header never says the chain was validated.
  it('should answer invalid_client as generated, although the certificate has the registered subject, and keep the code unused', async () => {
    const { stores, exchangeCode } = await providerWithPkiClient({ tlsClientAuthSanDns: 'client.example.com' });

    const [status, body] = await answerOf(await exchangeCode(OTHER_CERTIFICATE_HEADER));

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
    expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
  });

  // RFC 8705 §2: a certificate that does not match what is expected for the client_id fails the authentication.
  it.each<[string, Partial<ClientRegistration>, Record<string, string>]>([
    ['whose validated certificate does not have the registered subject', { tlsClientAuthSanDns: 'other.example.com' }, OTHER_CERTIFICATE_HEADER],
    ['that presents no certificate', { tlsClientAuthSanDns: 'client.example.com' }, {}],
    ['that registered no subject', {}, OTHER_CERTIFICATE_HEADER],
    [
      'that registered two subjects',
      { tlsClientAuthSanDns: 'client.example.com', tlsClientAuthSanEmail: 'client@example.com' },
      OTHER_CERTIFICATE_HEADER,
    ],
  ])('should answer invalid_client to a client %s', async (_name, subject, headers) => {
    validateEveryChain();
    const { exchangeCode } = await providerWithPkiClient(subject);

    const [status, body] = await answerOf(await exchangeCode(headers));

    expect(status).toBe(401);
    expect(body.error).toBe('invalid_client');
  });

  // RFC 8705 §3: a client registered for certificate-bound access tokens gets its token bound to the certificate that authenticated it.
  it('should bind the token to the certificate of a client registered for certificate-bound access tokens', async () => {
    validateEveryChain();
    const { exchangeCode } = await providerWithPkiClient(
      { tlsClientAuthSanUri: 'https://client.example.com/id' },
      { tlsClientCertificateBoundAccessTokens: true },
    );

    const [status, body] = await answerOf(await exchangeCode(OTHER_CERTIFICATE_HEADER));

    expect(status).toBe(200);
    expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': OTHER_CERTIFICATE_THUMBPRINT });
  });
});
