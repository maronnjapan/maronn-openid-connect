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
import { authenticateMtlsIntrospectionClient } from './authenticate-mtls-introspection-client.js';

describe('authenticateMtlsIntrospectionClient', () => {
  // RFC 8705 §2.2: the presented certificate is one of the certificates the client registered.
  it('should authenticate a self_signed_tls_client_auth client that presents its registered certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsIntrospectionClient(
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

    const mutualTls = await authenticateMtlsIntrospectionClient(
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

    const mutualTls = await authenticateMtlsIntrospectionClient(deps, { clientCert: null, dpop: null }, { client_id: client.clientId });

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2: the client names itself with client_id.
  it('should give no authentication when the request has no client_id', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsIntrospectionClient(deps, { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, {});

    expect(mutualTls).toBeUndefined();
  });
});

describe('POST /introspect with self_signed_tls_client_auth', () => {
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  async function appWithCertificateClient() {
    const db = createEmptyDatabase();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));
    return providerApp(db);
  }

  function introspect(headers: Record<string, string>): Request {
    return formPost('/introspect', { token: 'at-1', client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID }, headers);
  }

  // RFC 7662 §2.1: the caller authenticates, here with its client certificate (RFC 8705 §2.2).
  it('should describe a token to a client that presents its registered certificate', async () => {
    const { app, stores } = await appWithCertificateClient();
    await stores.accessTokenStore.set('at-1', accessTokenInfo({ clientId: SELF_SIGNED_CERTIFICATE_CLIENT_ID }));

    const response = await app.request(introspect(CERTIFICATE_HEADER));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ active: true, client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID });
  });

  // RFC 7662 §2.3 / RFC 6749 §5.2.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s', async (_name, headers) => {
    const { app, stores } = await appWithCertificateClient();
    await stores.accessTokenStore.set('at-1', accessTokenInfo({ clientId: SELF_SIGNED_CERTIFICATE_CLIENT_ID }));

    const response = await app.request(introspect(headers));

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
  });
});
