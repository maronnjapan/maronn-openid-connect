import type { AccessTokenInfo } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { TEST_ISSUER, requestTo } from '../../../../test-support/context.js';
import {
  OTHER_CERTIFICATE,
  RFC9440_CERTIFICATE,
  RFC9440_CERTIFICATE_THUMBPRINT,
  clientCertHeader,
} from '../../../../test-support/mtls.js';
import { providerApp } from '../../../../test-support/screens.js';
import { registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { registerUser } from '../../../db/memory/users.js';
import { UserInfoEndpointError } from '../../../endpoints/userinfo/response.js';
import { verifyCertificateBoundUserInfoAccess } from './verify-certificate-bound-access-token.js';

const USERINFO_ENDPOINT = `${TEST_ISSUER}/userinfo`;
const NO_CERTIFICATE = 'The access token is bound to a client certificate, but no client certificate was presented';
const ANOTHER_CERTIFICATE = 'The access token is bound to a different client certificate';

/** token-1 as the access token store keeps it, issued to client-1 for alice. */
function tokenRecord(): AccessTokenInfo {
  return {
    sub: 'alice',
    scope: ['openid', 'email'],
    clientId: 'client-1',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    audience: [USERINFO_ENDPOINT],
  };
}

/** The app with alice, client-1, and token-1 issued to the client for alice, bound to the certificate of boundThumbprint when given. */
async function setUp(boundThumbprint?: string) {
  const db = createEmptyDatabase();
  await registerUser(db, { sub: 'alice', email: 'alice@example.com', email_verified: true });
  await registerClient(db, {
    clientId: 'client-1',
    redirectUris: ['https://rp.example.com/callback'],
    grantTypes: ['authorization_code'],
    tokenEndpointAuthMethods: ['none'],
  });
  const bound = { ...tokenRecord(), cnf: { 'x5t#S256': boundThumbprint }, tokenType: 'Bearer' };
  await createProviderStores(db).accessTokenStore.set('token-1', boundThumbprint === undefined ? tokenRecord() : bound);
  return providerApp(db);
}

/** A GET of /userinfo with token-1 as a Bearer token and the headers. */
function userInfoRequest(headers: Record<string, string> = {}): Request {
  return requestTo('/userinfo', { headers: { Authorization: 'Bearer token-1', ...headers } });
}

describe('verifyCertificateBoundUserInfoAccess', () => {
  // RFC 8705 §3: the protected resource compares the certificate of the request with the one the token is bound to.
  it('should answer the request that presents the certificate the token is bound to', async () => {
    const app = await setUp(RFC9440_CERTIFICATE_THUMBPRINT);

    const response = await app.request(userInfoRequest({ 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ sub: 'alice' });
  });

  // RFC 8705 §3: "If they do not match, the resource access attempt MUST be rejected with an error,
  // per [RFC6750], using an HTTP 401 status code and the invalid_token error code."
  it.each([
    ['no certificate', {}, NO_CERTIFICATE],
    ['another certificate', { 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) }, ANOTHER_CERTIFICATE],
    ['a Client-Cert header that is not a certificate in a Byte Sequence', { 'Client-Cert': RFC9440_CERTIFICATE }, NO_CERTIFICATE],
  ])('should reject a certificate-bound token presented with %s with 401 invalid_token', async (_name, headers, description) => {
    const app = await setUp(RFC9440_CERTIFICATE_THUMBPRINT);

    const response = await app.request(userInfoRequest(headers));

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('WWW-Authenticate')).toContain('error="invalid_token"');
    expect(await response.json()).toEqual({ error: 'invalid_token', error_description: description });
  });

  it.each([
    ['without a certificate', {}],
    ['with a certificate', { 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }],
  ])('should answer a request with a token that is not bound to a certificate, %s', async (_name, headers) => {
    const app = await setUp();

    const response = await app.request(userInfoRequest(headers));

    expect(response.status).toBe(200);
  });

  describe('called by itself', () => {
    it('should accept the certificate the token is bound to', async () => {
      const tokenInfo = { ...tokenRecord(), cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT } } as AccessTokenInfo;

      const outcome = await verifyCertificateBoundUserInfoAccess(tokenInfo, {
        clientCert: clientCertHeader(RFC9440_CERTIFICATE),
        dpop: null,
      });

      expect(outcome).toBeUndefined();
    });

    it('should throw the 401 error of the UserInfo endpoint for another certificate', async () => {
      const tokenInfo = { ...tokenRecord(), cnf: { 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT } } as AccessTokenInfo;

      const outcome = await verifyCertificateBoundUserInfoAccess(tokenInfo, {
        clientCert: clientCertHeader(OTHER_CERTIFICATE),
        dpop: null,
      }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(outcome).toBeInstanceOf(UserInfoEndpointError);
      expect((outcome as UserInfoEndpointError).response.status).toBe(401);
    });

    it('should check nothing for a token bound to a DPoP key', async () => {
      const tokenInfo = { ...tokenRecord(), cnf: { jkt: 'jkt-1' } } as AccessTokenInfo;

      expect(await verifyCertificateBoundUserInfoAccess(tokenInfo, { clientCert: null, dpop: null })).toBeUndefined();
    });
  });
});
