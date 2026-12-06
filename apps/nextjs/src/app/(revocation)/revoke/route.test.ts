import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context';
import { accessTokenInfo, refreshTokenInfo } from '../../../test-support/fixtures';
import { createDatabase, registerClient } from '../../_oidc-provider/db';
import { stores } from '../../_oidc-provider/provider';
import { POST } from './route';

// provider.ts keeps its clients and stores in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) for the whole file, so every test
// stores tokens of its own, in a grant of its own.

const CLIENT_ID = 'revoke-route-confidential-client';
const CLIENT_SECRET = 'revoke-route-secret';
const PUBLIC_CLIENT_ID = 'revoke-route-public-client';

beforeAll(async () => {
  const db = createDatabase();
  await registerClient(db, {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: ['https://rp.example.com/callback'],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
  await registerClient(db, {
    clientId: PUBLIC_CLIENT_ID,
    redirectUris: ['https://spa.example.com/callback'],
    tokenEndpointAuthMethods: ['none'],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The provider of the signing keys provider.ts loads for each request (kept on globalThis). */
function signingKeyProvider(): SigningKeyProvider {
  return (globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider }).__oidcSigningKeyProvider;
}

/** A POST of the fields to /revoke as a form, authenticated as the confidential client with client_secret_basic. */
function revoke(fields: Record<string, string>, secret = CLIENT_SECRET): Request {
  return new Request(`${TEST_ISSUER}/revoke`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${btoa(`${CLIENT_ID}:${secret}`)}`,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

/** Stores an access and a refresh token of one grant of the client, named after the grant. */
async function storeGrant(grantId: string, clientId = CLIENT_ID): Promise<{ accessToken: string; refreshToken: string }> {
  const accessToken = `${grantId}-at`;
  const refreshToken = `${grantId}-rt`;
  await stores.accessTokenStore.set(accessToken, accessTokenInfo({ clientId, grantId }));
  await stores.refreshTokenStore.set(refreshToken, refreshTokenInfo({ clientId, grantId }));
  return { accessToken, refreshToken };
}

describe('POST /revoke', () => {
  // RFC 7009 §2.1 / §2.2: the refresh token and the access tokens of its grant go, and the answer is an empty 200.
  it('should revoke a refresh token with the access tokens of its grant and answer 200 with an empty body, never cached', async () => {
    const { accessToken, refreshToken } = await storeGrant('revoke-route-grant-1');

    const response = await POST(revoke({ token: refreshToken, token_type_hint: 'refresh_token' }));

    expect({
      status: response.status,
      cacheControl: response.headers.get('Cache-Control'),
      pragma: response.headers.get('Pragma'),
      body: await response.text(),
    }).toEqual({ status: 200, cacheControl: 'no-store', pragma: 'no-cache', body: '' });
    expect(await stores.refreshTokenStore.get(refreshToken)).toBeUndefined();
    expect(await stores.accessTokenStore.get(accessToken)).toBeUndefined();
  });

  // RFC 7009 §2.1: revoking an access token does not revoke the refresh token of its grant.
  it('should revoke an access token and keep the refresh token of its grant', async () => {
    const { accessToken, refreshToken } = await storeGrant('revoke-route-grant-2');

    const response = await POST(revoke({ token: accessToken }));

    expect(response.status).toBe(200);
    expect(await stores.accessTokenStore.get(accessToken)).toBeUndefined();
    expect(await stores.refreshTokenStore.get(refreshToken)).toBeDefined();
  });

  // RFC 7009 §2.2: an unknown token is answered like a revoked one.
  it('should answer 200 with an empty body for a token the provider never issued', async () => {
    const response = await POST(revoke({ token: 'revoke-route-unknown' }));

    expect({ status: response.status, body: await response.text() }).toEqual({ status: 200, body: '' });
  });

  // RFC 7009 §2.1: a public client identifies itself with its client_id alone.
  it('should let a public client revoke its own token with its client_id', async () => {
    const { accessToken } = await storeGrant('revoke-route-grant-3', PUBLIC_CLIENT_ID);
    const request = new Request(`${TEST_ISSUER}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: accessToken, client_id: PUBLIC_CLIENT_ID }).toString(),
    });

    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(await stores.accessTokenStore.get(accessToken)).toBeUndefined();
  });

  // RFC 7009 §2.1: a token issued to another client is refused and stays.
  it('should answer 400 invalid_grant for a token issued to another client, and keep the token', async () => {
    const { refreshToken } = await storeGrant('revoke-route-grant-4', 'revoke-route-other-client');

    const response = await POST(revoke({ token: refreshToken }));

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 400,
      cacheControl: 'no-store',
      body: { error: 'invalid_grant', error_description: 'Token was not issued to the requesting client' },
    });
    expect(await stores.refreshTokenStore.get(refreshToken)).toBeDefined();
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer 401 invalid_client with a Basic challenge for a wrong client_secret', async () => {
    const response = await POST(revoke({ token: 'revoke-route-unknown' }, 'wrong-secret'));

    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toBe('Basic realm="Client Authentication"');
    expect(await response.json()).toMatchObject({ error: 'invalid_client' });
  });

  // RFC 7009 §2.1: the request body is application/x-www-form-urlencoded.
  it('should answer 400 invalid_request, never cached, to a body that is not a form', async () => {
    const request = new Request(`${TEST_ISSUER}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}` },
      body: JSON.stringify({ token: 'revoke-route-unknown' }),
    });

    const response = await POST(request);

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 400,
      cacheControl: 'no-store',
      body: { error: 'invalid_request', error_description: 'Content-Type must be application/x-www-form-urlencoded' },
    });
  });

  // A body the OP cannot read is its own failure, answered like every other one: JSON, never cached.
  it('should answer 500 server_error, never cached, when the body cannot be read', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new Error('the connection was reset'));
      },
    });
    const request = new Request(`${TEST_ISSUER}/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}`,
      },
      body,
      duplex: 'half',
    } as RequestInit);

    const response = await POST(request);

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 500,
      cacheControl: 'no-store',
      body: { error: 'server_error' },
    });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error with the CORS headers when the signing keys cannot be loaded', async () => {
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));

    const response = await POST(revoke({ token: 'revoke-route-unknown' }));

    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(TEST_ISSUER);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });
});
