import { beforeAll, describe, expect, it } from 'vitest';
import { formPost } from '../../../test-support/context';
import { OTHER_CERTIFICATE, RFC9440_CERTIFICATE, clientCertHeader, selfSignedCertificateClient } from '../../../test-support/mtls';
import { createDatabase, registerClient, registerUser } from '../../_oidc-provider/db';
import { POST } from './route';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file.

const MTLS_CLIENT_ID = 'ciba-route-mtls-client';
const SUBJECT = 'ciba-route-mtls-user';
const CIBA_GRANT = 'urn:openid:params:grant-type:ciba';

beforeAll(async () => {
  await registerUser(createDatabase(), { sub: SUBJECT });
  await registerClient(
    createDatabase(),
    selfSignedCertificateClient([RFC9440_CERTIFICATE], { clientId: MTLS_CLIENT_ID, redirectUris: [], grantTypes: [CIBA_GRANT] }),
  );
});

/** A backchannel authentication request of the client of mutual TLS, which names itself with client_id only, with the headers. */
function certificateBackchannelAuthentication(headers: Record<string, string>): Request {
  return formPost('/backchannel_authentication', { client_id: MTLS_CLIENT_ID, scope: 'openid', login_hint: SUBJECT }, headers);
}

// RFC 8705 §2 / §2.2: the (feature: mtls) block before client authentication authenticates a client by its certificate.
describe('POST /backchannel_authentication of a client registered for self_signed_tls_client_auth', () => {
  // CIBA Core 1.0 §7.1: the client authenticates as at the token endpoint.
  it('should answer an auth_req_id to a client that presents its registered certificate', async () => {
    const response = await POST(certificateBackchannelAuthentication({ 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(typeof body['auth_req_id']).toBe('string');
  });

  // CIBA Core 1.0 §13 / RFC 6749 §5.2.
  it.each([
    ['without a client certificate', {}],
    ['with a certificate the client did not register', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s', async (_name, headers) => {
    const response = await POST(certificateBackchannelAuthentication(headers));

    expect([response.status, ((await response.json()) as { error: string }).error]).toEqual([401, 'invalid_client']);
  });
});
