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
import { authenticateMtlsDeviceClient } from './authenticate-mtls-device-client.js';

describe('authenticateMtlsDeviceClient', () => {
  // RFC 8705 §2.2: the presented certificate is one of the certificates the client registered.
  it('should authenticate a self_signed_tls_client_auth client that presents its registered certificate', async () => {
    const { deps, db } = await providerDependencies();
    const client = selfSignedCertificateClient([RFC9440_CERTIFICATE]);
    await registerClient(db, client);

    const mutualTls = await authenticateMtlsDeviceClient(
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

    const mutualTls = await authenticateMtlsDeviceClient(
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

    const mutualTls = await authenticateMtlsDeviceClient(deps, { clientCert: null, dpop: null }, { client_id: client.clientId });

    expect(mutualTls).toBeUndefined();
  });

  // RFC 8705 §2: the client names itself with client_id.
  it('should give no authentication when the request has no client_id', async () => {
    const { deps, db } = await providerDependencies();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE]));

    const mutualTls = await authenticateMtlsDeviceClient(deps, { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null }, {});

    expect(mutualTls).toBeUndefined();
  });
});

describe('POST /device_authorization with self_signed_tls_client_auth', () => {
  const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
  const CERTIFICATE_HEADER = { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) };

  async function appWithCertificateClient() {
    const db = createEmptyDatabase();
    await registerClient(db, selfSignedCertificateClient([RFC9440_CERTIFICATE], { redirectUris: [], grantTypes: [DEVICE_GRANT] }));
    return providerApp(db);
  }

  function deviceAuthorization(headers: Record<string, string>): Request {
    return formPost('/device_authorization', { client_id: SELF_SIGNED_CERTIFICATE_CLIENT_ID, scope: 'openid' }, headers);
  }

  // RFC 8628 §3.1: the client authentication of the token endpoint applies, here the client certificate (RFC 8705 §2.2).
  it('should answer a device_code to a client that presents its registered certificate', async () => {
    const { app } = await appWithCertificateClient();

    const response = await app.request(deviceAuthorization(CERTIFICATE_HEADER));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(typeof body['device_code']).toBe('string');
  });

  // RFC 8628 §3.1 / RFC 6749 §5.2.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s', async (_name, headers) => {
    const { app } = await appWithCertificateClient();

    const response = await app.request(deviceAuthorization(headers));

    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
  });
});
