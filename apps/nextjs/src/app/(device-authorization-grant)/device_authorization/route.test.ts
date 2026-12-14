import { beforeAll, describe, expect, it } from 'vitest';
import { formPost } from '../../../test-support/context';
import { OTHER_CERTIFICATE, RFC9440_CERTIFICATE, clientCertHeader, selfSignedCertificateClient } from '../../../test-support/mtls';
import { createDatabase, registerClient } from '../../_oidc-provider/db';
import { POST } from './route';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file.

const MTLS_CLIENT_ID = 'device-route-mtls-client';
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

beforeAll(async () => {
  await registerClient(
    createDatabase(),
    selfSignedCertificateClient([RFC9440_CERTIFICATE], { clientId: MTLS_CLIENT_ID, redirectUris: [], grantTypes: [DEVICE_GRANT] }),
  );
});

/** A device authorization request of the client of mutual TLS, which names itself with client_id only, with the headers. */
function certificateDeviceAuthorization(headers: Record<string, string>): Request {
  return formPost('/device_authorization', { client_id: MTLS_CLIENT_ID, scope: 'openid' }, headers);
}

// RFC 8705 §2 / §2.2: the (feature: mtls) block before client authentication authenticates a client by its certificate.
describe('POST /device_authorization of a client registered for self_signed_tls_client_auth', () => {
  // RFC 8628 §3.1: the client authentication of the token endpoint applies.
  it('should answer a device_code to a client that presents its registered certificate', async () => {
    const response = await POST(certificateDeviceAuthorization({ 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(typeof body['device_code']).toBe('string');
  });

  // RFC 8628 §3.1 / RFC 6749 §5.2.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s', async (_name, headers) => {
    const response = await POST(certificateDeviceAuthorization(headers));

    expect([response.status, ((await response.json()) as { error: string }).error]).toEqual([401, 'invalid_client']);
  });
});
