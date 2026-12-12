import { describe, expect, it } from 'vitest';
import { formPost, providerDependencies } from '../../../../test-support/context.js';
import { providerApp } from '../../../../test-support/feature-endpoints.js';
import {
  OTHER_CERTIFICATE,
  RFC9440_CERTIFICATE,
  SELF_SIGNED_CERTIFICATE_CLIENT_ID,
  clientCertHeader,
  selfSignedCertificateClient,
} from '../../../../test-support/mtls.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { registerUser } from '../../../db/memory/users.js';
import { authenticateMtlsCibaClient } from './authenticate-mtls-ciba-client.js';

describe('authenticateMtlsCibaClient', () => {
  // RFC 8705 §2.2: the presented certificate is one of the certificates the client registered.
  it('should authenticate a self_signed_tls_client_auth client that presents its registered certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsCibaClient(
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

    const mutualTls = await authenticateMtlsCibaClient(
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

    const mutualTls = await authenticateMtlsCibaClient(deps, { clientCert: null, dpop: null }, { client_id: client.clientId });

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2: the client names itself with client_id.
  it('should give no authentication when the request has no client_id', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsCibaClient(deps, { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, {});

    expect(mutualTls).toBeUndefined();
  });
});

describe('POST /backchannel_authentication with self_signed_tls_client_auth', () => {
  const CIBA_GRANT = 'urn:openid:params:grant-type:ciba';
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  /** The provider with a CIBA client of mutual TLS and a user named by a fresh sub (the CIBA store is shared). */
  async function appWithCertificateClient() {
    const db = createEmptyDatabase();
    const subject = 'user-' + crypto.randomUUID();
    await registerUser(db, { sub: subject });
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE], { redirectUris: [], grantTypes: [CIBA_GRANT] }));
    const { app } = await providerApp(db);
    return { app, subject };
  }

  function backchannelAuthentication(subject: string, headers: Record<string, string>): Request {
    return formPost(
      '/backchannel_authentication',
      { client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID, scope: 'openid', login_hint: subject },
      headers,
    );
  }

  // CIBA Core 1.0 §7.1: the client authenticates as at the token endpoint, here with its client certificate (RFC 8705 §2.2).
  it('should answer an auth_req_id to a client that presents its registered certificate', async () => {
    const { app, subject } = await appWithCertificateClient();

    const response = await app.request(backchannelAuthentication(subject, CERTIFICATE_HEADER));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(typeof body['auth_req_id']).toBe('string');
  });

  // CIBA Core 1.0 §13 / RFC 6749 §5.2.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s', async (_name, headers) => {
    const { app, subject } = await appWithCertificateClient();

    const response = await app.request(backchannelAuthentication(subject, headers));

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
  });
});
