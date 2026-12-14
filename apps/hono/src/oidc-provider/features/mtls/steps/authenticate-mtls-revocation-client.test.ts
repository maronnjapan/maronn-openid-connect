import { describe, expect, it } from 'vitest';
import { formPost, providerDependencies } from '../../../../test-support/context.js';
import { accessTokenInfo, providerApp } from '../../../../test-support/feature-endpoints.js';
import {
  OTHER_CERTIFICATE,
  RFC9440_CERTIFICATE,
  SELF_SIGNED_CERTIFICATE_CLIENT_ID,
  clientCertHeader,
  selfSignedCertificateClient,
} from '../../../../test-support/mtls.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { authenticateMtlsRevocationClient } from './authenticate-mtls-revocation-client.js';

describe('authenticateMtlsRevocationClient', () => {
  // RFC 8705 §2.2: the presented certificate is one of the certificates the client registered.
  it('should authenticate a self_signed_tls_client_auth client that presents its registered certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsRevocationClient(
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

    const mutualTls = await authenticateMtlsRevocationClient(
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

    const mutualTls = await authenticateMtlsRevocationClient(deps, { clientCert: null, dpop: null }, { client_id: client.clientId });

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2: the client names itself with client_id.
  it('should give no authentication when the request has no client_id', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsRevocationClient(deps, { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, {});

    expect(mutualTls).toBeUndefined();
  });
});

describe('POST /revoke with self_signed_tls_client_auth', () => {
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  async function appWithCertificateClient() {
    const db = createEmptyDatabase();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));
    const provider = await providerApp(db);
    await provider.stores.accessTokenStore.set('at-1', accessTokenInfo({ clientId: SELF_SIGNED_CERTIFICATE_CLIENT_ID, grantId: 'grant-1' }));
    return { ...provider, db };
  }

  function revoke(headers: Record<string, string>): Request {
    return formPost('/revoke', { token: 'at-1', client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID }, headers);
  }

  // RFC 7009 §2.1: the client authenticates, here with its client certificate (RFC 8705 §2.2), and revokes its token.
  it('should revoke the token of a client that presents its registered certificate', async () => {
    const { app, db } = await appWithCertificateClient();

    const response = await app.request(revoke(CERTIFICATE_HEADER));

    expect(response.status).toBe(200);
    expect(db.accessTokens.has('at-1')).toBe(false);
  });

  // RFC 7009 §2.2.1 / RFC 6749 §5.2: the token stays when the client does not authenticate.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s, and keep the token', async (_name, headers) => {
    const { app, db } = await appWithCertificateClient();

    const response = await app.request(revoke(headers));

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    expect(db.accessTokens.has('at-1')).toBe(true);
  });
});
