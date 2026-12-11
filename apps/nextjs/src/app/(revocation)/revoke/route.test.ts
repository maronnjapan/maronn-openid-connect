import { beforeAll, describe, expect, it } from 'vitest';
import { formPost } from '../../../test-support/context';
import { accessTokenInfo } from '../../../test-support/fixtures';
import { OTHER_CERTIFICATE, RFC9440_CERTIFICATE, clientCertHeader, selfSignedCertificateClient } from '../../../test-support/mtls';
import { createDatabase, registerClient } from '../../_oidc-provider/db';
import { stores } from '../../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file.

const MTLS_CLIENT_ID = 'revoke-route-mtls-client';

beforeAll(async () => {
  await registerClient(createDatabase(), selfSignedCertificateClient([RFC9440_CERTIFICATE], { clientId: MTLS_CLIENT_ID }));
});

/** A POST of a token to /revoke by the client of mutual TLS, which names itself with client_id only, with the headers. */
function certificateRevoke(token: string, headers: Record<string, string>): Request {
  return formPost('/revoke', { token, client_id: MTLS_CLIENT_ID }, headers);
}

// RFC 8705 §2 / §2.2: the (feature: mtls) block before client authentication authenticates a client by its certificate.
describe('POST /revoke of a client registered for self_signed_tls_client_auth', () => {
  // RFC 7009 §2.1: the authenticated client revokes its token.
  it('should revoke the token of a client that presents its registered certificate', async () => {
    await stores.accessTokenStore.set('revoke-route-at-1', accessTokenInfo({ clientId: MTLS_CLIENT_ID, grantId: 'revoke-route-grant-1' }));

    const response = await POST(certificateRevoke('revoke-route-at-1', { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }));

    expect(response.status).toBe(200);
    expect(await stores.accessTokenStore.get('revoke-route-at-1')).toBeUndefined();
  });

  // RFC 7009 §2.2.1 / RFC 6749 §5.2: the token stays when the client does not authenticate.
  it.each([
    ['without a client certificate', 'revoke-route-at-2', {}],
    ['with a certificate the client did not register', 'revoke-route-at-3', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }],
  ])('should answer 401 invalid_client to a request %s, and keep the token', async (_name, token, headers) => {
    await stores.accessTokenStore.set(token, accessTokenInfo({ clientId: MTLS_CLIENT_ID, grantId: `${token}-grant` }));

    const response = await POST(certificateRevoke(token, headers));

    expect([response.status, ((await response.json()) as { error: string }).error]).toEqual([401, 'invalid_client']);
    expect(await stores.accessTokenStore.get(token)).toBeDefined();
  });
});
