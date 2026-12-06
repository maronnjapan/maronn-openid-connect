import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context';
import { createDatabase, registerClient, registerUser } from '../../_oidc-provider/db';
import { cibaAuthenticationRequestStore } from '../../_oidc-provider/features/ciba/store';
import { POST } from './route';

// provider.ts keeps its clients and users in the key-value store of db/ (in
// memory for the tests, vitest.config.ts) and the ciba feature its
// authentication requests in one cibaAuthenticationRequestStore, both for the
// whole file: every auth_req_id a test gets is new.

const CIBA_GRANT = 'urn:openid:params:grant-type:ciba';
const CLIENT_ID = 'ciba-route-client';
const SCOPED_CLIENT_ID = 'ciba-route-scoped-client';
const CLIENT_SECRET = 'ciba-route-secret';
/** The End-User the login_hint names: the user store reads the hint as the username (resolveCibaUser() of features/ciba/user.ts). */
const SUBJECT = 'ciba-route-alice';

beforeAll(async () => {
  const db = createDatabase();
  await registerUser(db, { sub: SUBJECT });
  await registerClient(db, {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: [],
    grantTypes: [CIBA_GRANT],
    tokenEndpointAuthMethods: ['client_secret_basic'],
  });
  await registerClient(db, {
    clientId: SCOPED_CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    redirectUris: [],
    grantTypes: [CIBA_GRANT],
    tokenEndpointAuthMethods: ['client_secret_basic'],
    scope: ['openid'],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The provider of the signing keys provider.ts loads for each request (kept on globalThis). */
function signingKeyProvider(): SigningKeyProvider {
  return (globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider }).__oidcSigningKeyProvider;
}

/** A POST of the body to /backchannel_authentication as a form, authenticated with client_secret_basic. */
function backchannelAuthenticationRequest(
  body: BodyInit,
  { clientId = CLIENT_ID, secret = CLIENT_SECRET, contentType = 'application/x-www-form-urlencoded' } = {},
): Request {
  return new Request(`${TEST_ISSUER}/backchannel_authentication`, {
    method: 'POST',
    headers: { 'Content-Type': contentType, Authorization: `Basic ${btoa(`${clientId}:${secret}`)}` },
    body,
    duplex: 'half',
  } as RequestInit);
}

describe('POST /backchannel_authentication', () => {
  // CIBA Core 1.0 §7.1 - §7.3: the client gets an auth_req_id, and the OP keeps a pending request for the user of the hint.
  it('should acknowledge a request for a known user with an auth_req_id, never cached, and store a pending request', async () => {
    const response = await POST(
      backchannelAuthenticationRequest(new URLSearchParams({ scope: 'openid email', login_hint: SUBJECT, binding_message: 'W4SCT' }).toString()),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect({
      status: response.status,
      cacheControl: response.headers.get('Cache-Control'),
      pragma: response.headers.get('Pragma'),
      body,
    }).toEqual({
      status: 200,
      cacheControl: 'no-store',
      pragma: 'no-cache',
      body: { auth_req_id: body['auth_req_id'], expires_in: 120, interval: 5 },
    });
    expect(await cibaAuthenticationRequestStore.findByAuthReqId(String(body['auth_req_id']))).toMatchObject({
      clientId: CLIENT_ID,
      subject: SUBJECT,
      scope: ['openid', 'email'],
      bindingMessage: 'W4SCT',
      status: 'pending',
    });
  });

  // CIBA Core 1.0 §7.1: the request is an application/x-www-form-urlencoded POST.
  it('should answer 400 invalid_request, never cached, to a body that is not a form', async () => {
    const response = await POST(
      backchannelAuthenticationRequest(JSON.stringify({ scope: 'openid', login_hint: SUBJECT }), { contentType: 'application/json' }),
    );

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 400,
      cacheControl: 'no-store',
      body: {
        error: 'invalid_request',
        error_description: 'Backchannel authentication requests must use application/x-www-form-urlencoded',
      },
    });
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should answer 400 invalid_request naming a repeated parameter', async () => {
    const response = await POST(backchannelAuthenticationRequest(`scope=openid&login_hint=${SUBJECT}&login_hint=bob`));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Parameter "login_hint" must not be repeated' },
    });
  });

  // RFC 7591 §2: a client that registered its scopes may request only those.
  it('should answer 400 invalid_scope to a scope the client did not register', async () => {
    const response = await POST(backchannelAuthenticationRequest(`scope=openid+email&login_hint=${SUBJECT}`, { clientId: SCOPED_CLIENT_ID }));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { error: 'invalid_scope', error_description: 'Client is not registered for scope: email' },
    });
  });

  // CIBA Core 1.0 §13: no user matches the hint, and the description never echoes it (§15).
  it('should answer 400 unknown_user_id to a login_hint that matches no user', async () => {
    const response = await POST(backchannelAuthenticationRequest('scope=openid&login_hint=ciba-route-mallory'));

    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { error: 'unknown_user_id', error_description: 'The login_hint could not be matched to a user' },
    });
  });

  // RFC 6749 §5.2: a failed client authentication is a 401 with a Basic challenge.
  it('should answer 401 invalid_client with a Basic challenge, never cached, for a wrong client_secret', async () => {
    const response = await POST(backchannelAuthenticationRequest(`scope=openid&login_hint=${SUBJECT}`, { secret: 'wrong-secret' }));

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

    const response = await POST(backchannelAuthenticationRequest(body));

    expect({ status: response.status, cacheControl: response.headers.get('Cache-Control'), body: await response.json() }).toEqual({
      status: 500,
      cacheControl: 'no-store',
      body: { error: 'server_error' },
    });
  });

  // Like the other endpoints of every framework, the endpoint stops when the signing keys cannot be loaded.
  it('should answer 503 server_error with the CORS headers when the signing keys cannot be loaded', async () => {
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));

    const response = await POST(backchannelAuthenticationRequest(`scope=openid&login_hint=${SUBJECT}`));

    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(TEST_ISSUER);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
  });
});
