import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context';
import { createDatabase, registerClient } from '../../_oidc-provider/db';
import { deviceAuthorizationStore } from '../../_oidc-provider/features/device-authorization-grant/store';
import { POST } from './route';

// provider.ts keeps its clients in the key-value store of db/ (in memory for
// the tests, vitest.config.ts) and the device-authorization-grant feature its
// records in one deviceAuthorizationStore, both for the whole file: every
// device_code a test gets is new.

const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
const CLIENT_ID = 'device-route-client';
const CLIENT_SECRET = 'device-route-secret';
const WEB_CLIENT_ID = 'device-route-web-client';

beforeAll(async () => {
  const db = createDatabase();
  await registerClient(db, {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: [],
    grantTypes: [DEVICE_GRANT],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
  await registerClient(db, {
    clientId: WEB_CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: ['https://rp.example.com/callback'],
    grantTypes: ['authorization_code'],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The provider of the signing keys provider.ts loads for each request (kept on globalThis). */
function signingKeyProvider(): SigningKeyProvider {
  return (globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider }).__oidcSigningKeyProvider;
}

/** A POST of the body to /device_authorization as a form, authenticated with client_secret_basic. */
function deviceAuthorizationRequest(
  body: BodyInit,
  { clientId = CLIENT_ID, secret = CLIENT_SECRET, contentType = 'application/x-www-form-urlencoded' } = {},
): Request {
  return new Request(`${TEST_ISSUER}/device_authorization`, {
    method: 'POST',
    headers: { 'Content-Type': contentType, Authorization: `Basic ${btoa(`${clientId}:${secret}`)}` },
    body,
    duplex: 'half',
  } as RequestInit);
}

describe('POST /device_authorization', () => {
  // RFC 8628 §3.1 / §3.2: the device gets the codes, and the OP keeps a pending record of them.
  it('should answer a device client with a device_code and a user_code, never cached, and store a pending record', async () => {
    const response = await POST(deviceAuthorizationRequest('scope=openid+profile'));
    const body = (await response.json()) as Record<string, unknown>;

    expect({
      status: response.status,
      cacheControl: response.headers.get('Cache-Control'),
      pragma: response.headers.get('Pragma'),
    }).toEqual({ status: 200, cacheControl: 'no-store', pragma: 'no-cache' });
    expect(body).toMatchObject({
      verification_uri: `${TEST_ISSUER}/device`,
      verification_uri_complete: `${TEST_ISSUER}/device?user_code=${String(body['user_code'])}`,
      expires_in: 600,
      interval: 5,
    });
    expect(await deviceAuthorizationStore.findByDeviceCode(String(body['device_code']))).toMatchObject({
      clientId: CLIENT_ID,
      scope: ['openid', 'profile'],
      status: 'pending',
      userCodeDisplay: body['user_code'],
    });
  });

  // RFC 8628 §3.1: the request is an application/x-www-form-urlencoded POST.
  it('should answer 400 invalid_request, never cached, to a body that is not a form', async () => {
    const response = await POST(deviceAuthorizationRequest(JSON.stringify({ scope: 'openid' }), { contentType: 'application/json' }));

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 400,
      cacheControl: 'no-store',
      body: {
        error: 'invalid_request',
        error_description: 'Device authorization requests must use application/x-www-form-urlencoded',
      },
    });
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should answer 400 invalid_request naming a repeated parameter', async () => {
    const response = await POST(deviceAuthorizationRequest('scope=openid&scope=email'));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Parameter "scope" must not be repeated' },
    });
  });

  // RFC 6749 §5.2: the client is not registered for the device_code grant.
  it('should answer 400 unauthorized_client to a client without the device_code grant', async () => {
    const response = await POST(deviceAuthorizationRequest('scope=openid', { clientId: WEB_CLIENT_ID }));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { error: 'unauthorized_client', error_description: 'The client is not authorized to use the device_code grant' },
    });
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer 401 invalid_client with a Basic challenge, never cached, for a wrong client_secret', async () => {
    const response = await POST(deviceAuthorizationRequest('scope=openid', { secret: 'wrong-secret' }));

    expect({
      status: response.status,
      cacheControl: response.headers.get('Cache-Control'),
      wwwAuthenticate: response.headers.get('WWW-Authenticate'),
      body: await response.json(),
    }).toEqual({
      status: 401,
      cacheControl: 'no-store',
      wwwAuthenticate: 'Basic realm="Client Authentication"',
      body: { error: 'invalid_client', error_description: 'Client authentication failed' },
    });
  });

  // A body the OP cannot read is its own failure, answered like every other one: JSON, never cached.
  it('should answer 500 server_error, never cached, when the body cannot be read', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new Error('the connection was reset'));
      },
    });

    const response = await POST(deviceAuthorizationRequest(body));

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 500,
      cacheControl: 'no-store',
      body: { error: 'server_error' },
    });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error with the CORS headers when the signing keys cannot be loaded', async () => {
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));

    const response = await POST(deviceAuthorizationRequest('scope=openid'));

    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(TEST_ISSUER);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });
});
