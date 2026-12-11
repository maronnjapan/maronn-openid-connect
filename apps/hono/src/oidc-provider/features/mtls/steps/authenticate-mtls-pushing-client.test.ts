import { afterEach, describe, expect, it, vi } from 'vitest';
import { formPost, providerDependencies } from '../../../../test-support/context.js';
import { TEST_CODE_CHALLENGE, providerApp } from '../../../../test-support/feature-endpoints.js';
import {
  OTHER_CERTIFICATE,
  PKI_CERTIFICATE_CLIENT_ID,
  RFC9440_CERTIFICATE,
  SELF_SIGNED_CERTIFICATE_CLIENT_ID,
  clientCertHeader,
  pkiCertificateClient,
  selfSignedCertificateClient,
} from '../../../../test-support/mtls.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import * as certificateReader from '../certificate.js';
import { authenticateMtlsPushingClient } from './authenticate-mtls-pushing-client.js';

describe('authenticateMtlsPushingClient', () => {
  // RFC 8705 §2.2: the presented certificate is one of the certificates the client registered.
  it('should authenticate a self_signed_tls_client_auth client that presents its registered certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsPushingClient(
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

    const mutualTls = await authenticateMtlsPushingClient(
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

    const mutualTls = await authenticateMtlsPushingClient(deps, { clientCert: null, dpop: null }, { client_id: client.clientId });

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2: the client names itself with client_id.
  it('should give no authentication when the request has no client_id', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsPushingClient(deps, { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, {});

    expect(mutualTls).toBeUndefined();
  });
});

describe('POST /par with self_signed_tls_client_auth', () => {
  const REDIRECT_URI = 'https://client.example.com/callback';
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  async function appWithCertificateClient() {
    const db = createEmptyDatabase();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));
    return providerApp(db);
  }

  function pushedRequest(headers: Record<string, string>): Request {
    return formPost(
      '/par',
      {
        client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID,
        response_type: 'code',
        redirect_uri: REDIRECT_URI,
        scope: 'openid',
        state: 'state-1',
        code_challenge: TEST_CODE_CHALLENGE,
        code_challenge_method: 'S256',
      },
      headers,
    );
  }

  // RFC 9126 §2: the PAR endpoint authenticates the client the way the token endpoint does (RFC 8705 §2.2).
  it('should accept the pushed request of a client that presents its registered certificate', async () => {
    const { app } = await appWithCertificateClient();

    const response = await app.request(pushedRequest(CERTIFICATE_HEADER));
    const body = (await response.json()) as { request_uri?: string };

    expect(response.status).toBe(201);
    expect(body.request_uri).toMatch(/^urn:ietf:params:oauth:request_uri:/);
  });

  // RFC 9126 §2.3 / RFC 6749 §5.2.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a pushed request %s', async (_name, headers) => {
    const { app } = await appWithCertificateClient();

    const response = await app.request(pushedRequest(headers));

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
  });
});

describe('POST /par with tls_client_auth', () => {
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Stand in for a TLS terminator that validates the chain of every client certificate. */
  function validateEveryChain(): void {
    const read = certificateReader.readClientCertificate;
    vi.spyOn(certificateReader, 'readClientCertificate').mockImplementation(async (input) => {
      const certificate = await read(input);
      return certificate === undefined ? undefined : { ...certificate, chainVerified: true };
    });
  }

  async function appWithPkiClient() {
    const db = createEmptyDatabase();
    await registerClient(db, pkiCertificateClient({ tlsClientAuthSanEmail: 'client@example.com' }));
    return providerApp(db);
  }

  function pushedRequest(headers: Record<string, string>): Request {
    return formPost(
      '/par',
      {
        client_id: PKI_CERTIFICATE_CLIENT_ID,
        response_type: 'code',
        redirect_uri: 'https://client.example.com/callback',
        scope: 'openid',
        state: 'state-1',
        code_challenge: TEST_CODE_CHALLENGE,
        code_challenge_method: 'S256',
      },
      headers,
    );
  }

  // RFC 9126 §2: the PAR endpoint authenticates the client the way the token endpoint does (RFC 8705 §2.1).
  it('should accept the pushed request of a client whose registered subject is a name of the validated certificate', async () => {
    validateEveryChain();
    const { app } = await appWithPkiClient();

    const response = await app.request(pushedRequest(CERTIFICATE_HEADER));
    const body = (await response.json()) as { request_uri?: string };

    expect(response.status).toBe(201);
    expect(body.request_uri).toMatch(/^urn:ietf:params:oauth:request_uri:/);
  });

  // RFC 8705 §2.1: the reader of the Client-Cert header never says the chain was validated.
  it('should answer 401 invalid_client as generated, although the certificate has the registered subject', async () => {
    const { app } = await appWithPkiClient();

    const response = await app.request(pushedRequest(CERTIFICATE_HEADER));

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
  });
});
