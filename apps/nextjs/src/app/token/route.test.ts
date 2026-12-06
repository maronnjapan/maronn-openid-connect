import type { AuthorizationCodeData, SigningKeyProvider } from '@maronn-openid-connect/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../test-support/context';
import { decodeJwt } from '../../test-support/jwt';
import type { ClientRegistration } from '../_oidc-provider/config';
import { createDatabase, registerClient } from '../_oidc-provider/db';
import { stores } from '../_oidc-provider/provider';
import { POST } from './route';

/** 2026-01-01T00:00:00Z in Unix seconds: the clock of every test. */
const NOW = 1767225600;
const TOKEN_ENDPOINT = `${TEST_ISSUER}/token`;
const REDIRECT_URI = 'https://rp.example.com/callback';
const CLIENT_SECRET = 'token-route-client-secret';
const TOKEN_EXCHANGE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:token-exchange';
const ACCESS_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:access_token';

interface TokenBody {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
  id_token?: string;
  refresh_token?: string;
}

let sequence = 0;

/** A value of its own for each use, so the tests of the file do not share records. */
function unique(prefix: string): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

/** The signing key provider that provider.ts keeps on globalThis. */
function signingKeyProvider(): SigningKeyProvider {
  return (globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider }).__oidcSigningKeyProvider;
}

/** A confidential client of its own (client_secret_basic), registered with the members of client added. */
async function confidentialClient(client: Partial<ClientRegistration> = {}): Promise<string> {
  const clientId = unique('token-client');
  await registerClient(createDatabase(), {
    clientId,
    clientSecret: CLIENT_SECRET,
    redirectUris: [REDIRECT_URI],
    grantTypes: ['authorization_code', 'refresh_token'],
    tokenEndpointAuthMethods: ['client_secret_basic'],
    ...client,
  });
  return clientId;
}

/** An unused authorization code for alice, issued to clientId for openid and offline_access. */
async function storedCode(clientId: string): Promise<string> {
  const code = unique('token-code');
  const record: AuthorizationCodeData = {
    code,
    grantId: unique('grant'),
    clientId,
    redirectUri: REDIRECT_URI,
    redirectUriExplicit: true,
    scope: ['openid', 'offline_access'],
    subject: 'alice',
    used: false,
    expiresAt: NOW + 300,
    authTime: NOW - 60,
    nonce: 'nonce-1',
  };
  await stores.authCodeStore.set(code, record);
  return code;
}

/** A POST of the form fields to the token endpoint, with the Basic credentials of clientId (CLIENT_SECRET unless secret). */
function post(clientId: string, fields: Record<string, string>, headers: Record<string, string> = {}, secret = CLIENT_SECRET): Promise<Response> {
  return POST(
    new Request(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

/** The status, the no-store pair and the JSON body of a response. */
async function answerOf(response: Response): Promise<{ status: number; cacheControl: string | null; pragma: string | null; body: unknown }> {
  return {
    status: response.status,
    cacheControl: response.headers.get('Cache-Control'),
    pragma: response.headers.get('Pragma'),
    body: await response.json(),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('token', () => {
  // OIDC Core 1.0 §3.1.3.3 / RFC 6749 §5.1: the token response is never cached; clientCors decides the CORS headers.
  it('should exchange a code for an access token, an ID Token and a refresh token, never cached, with the CORS headers', async () => {
    const clientId = await confidentialClient();
    const code = await storedCode(clientId);

    const response = await post(clientId, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI }, { Origin: 'https://rp.example.com' });
    const body = (await response.json()) as TokenBody;

    expect({
      status: response.status,
      cacheControl: response.headers.get('Cache-Control'),
      pragma: response.headers.get('Pragma'),
      allowOrigin: response.headers.get('Access-Control-Allow-Origin'),
      members: Object.keys(body),
      tokenType: body.token_type,
      scope: body.scope,
    }).toEqual({
      status: 200,
      cacheControl: 'no-store',
      pragma: 'no-cache',
      allowOrigin: TEST_ISSUER,
      members: ['access_token', 'token_type', 'expires_in', 'id_token', 'scope', 'refresh_token'],
      tokenType: 'Bearer',
      scope: 'openid offline_access',
    });
    expect(decodeJwt(body.id_token as string).payload).toMatchObject({ iss: TEST_ISSUER, sub: 'alice', aud: clientId, nonce: 'nonce-1', auth_time: NOW - 60 });
    expect(await stores.accessTokenStore.get(body.access_token)).toMatchObject({ sub: 'alice', clientId, iat: NOW });
    expect((await stores.authCodeStore.get(code))?.used).toBe(true);
  });

  // OAuth 2.1 §4.3.1: the refresh token is rotated, and the one presented cannot be used again.
  it('should refresh with the refresh token the code gave, and rotate it', async () => {
    const clientId = await confidentialClient();
    const first = (await (await post(clientId, { grant_type: 'authorization_code', code: await storedCode(clientId), redirect_uri: REDIRECT_URI })).json()) as TokenBody;

    const response = await post(clientId, { grant_type: 'refresh_token', refresh_token: first.refresh_token as string });
    const body = (await response.json()) as TokenBody;

    expect(response.status).toBe(200);
    expect(body.refresh_token).not.toBe(first.refresh_token);
    expect(await stores.refreshTokenStore.get(first.refresh_token as string)).toMatchObject({ used: true });
    expect(await stores.refreshTokenStore.get(body.refresh_token as string)).toMatchObject({ subject: 'alice', clientId, used: false });
  });

  // RFC 6749 §4.4.3: the client_credentials grant, answered by the block of its feature, gives no refresh token and no ID Token.
  it('should answer the client_credentials grant in the block of its feature', async () => {
    const clientId = await confidentialClient({ grantTypes: ['client_credentials'], scope: ['api:read'] });

    const response = await post(clientId, { grant_type: 'client_credentials', scope: 'api:read' });
    const body = (await response.json()) as TokenBody;

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(Object.keys(body)).toEqual(['access_token', 'token_type', 'expires_in', 'scope']);
    expect(decodeJwt(body.access_token).payload).toMatchObject({ sub: clientId, client_id: clientId, scope: 'api:read' });
  });

  // RFC 8693 §2.2.2: the error a step of a feature decides is answered as it is, never cached.
  it('should answer the error the block of a feature decides as it is', async () => {
    const clientId = await confidentialClient({ grantTypes: [TOKEN_EXCHANGE_GRANT_TYPE] });

    const response = await post(clientId, { grant_type: TOKEN_EXCHANGE_GRANT_TYPE, subject_token: 'unknown-token', subject_token_type: ACCESS_TOKEN_TYPE });

    expect(await answerOf(response)).toEqual({
      status: 400,
      cacheControl: 'no-store',
      pragma: 'no-cache',
      body: { error: 'invalid_request', error_description: 'The provided subject_token is not valid' },
    });
  });

  // RFC 6749 §4.1.3 / §3.2: a body that is not one form of unique parameters with grant_type is rejected before any grant.
  it.each([
    ['a JSON body', { 'Content-Type': 'application/json' }, 'grant_type=authorization_code', 'Token requests must use application/x-www-form-urlencoded'],
    ['a repeated parameter', {}, 'grant_type=authorization_code&grant_type=refresh_token', 'Parameter "grant_type" must not be repeated'],
    ['no grant_type', {}, 'code=abc', 'Missing required parameter: grant_type'],
  ])('should reject %s with invalid_request', async (_name, headers, body, description) => {
    const clientId = await confidentialClient();

    const response = await POST(
      new Request(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${btoa(`${clientId}:${CLIENT_SECRET}`)}`, ...headers },
        body,
      }),
    );

    expect(await answerOf(response)).toEqual({
      status: 400,
      cacheControl: 'no-store',
      pragma: 'no-cache',
      body: { error: 'invalid_request', error_description: description },
    });
  });

  // A body the OP cannot read is its own failure, answered like every other one: JSON, never cached.
  it('should answer 500 server_error, never cached, when the body cannot be read', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new Error('the connection was reset'));
      },
    });

    const response = await POST(
      new Request(TOKEN_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, duplex: 'half' } as RequestInit),
    );

    expect(await answerOf(response)).toEqual({ status: 500, cacheControl: 'no-store', pragma: 'no-cache', body: { error: 'server_error' } });
  });

  // RFC 6749 §5.2 / RFC 6750 §3: a failed client authentication is a 401 with the challenge of Basic.
  it('should answer 401 invalid_client with WWW-Authenticate for a wrong client secret, and leave the code unused', async () => {
    const clientId = await confidentialClient();
    const code = await storedCode(clientId);

    const response = await post(clientId, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI }, {}, 'wrong-secret');

    expect(response.status).toBe(401);
    expect(response.headers.get('WWW-Authenticate')).toMatch(/^Basic /);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client');
    expect((await stores.authCodeStore.get(code))?.used).toBe(false);
  });

  // RFC 6749 §5.2: a grant_type no block answers is unsupported_grant_type.
  it('should answer unsupported_grant_type for a grant no block answers', async () => {
    const clientId = await confidentialClient();

    const response = await post(clientId, { grant_type: 'urn:example:unknown-grant' });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe('unsupported_grant_type');
  });

  // OIDC Dynamic Client Registration 1.0 §2: a client whose id_token_signed_response_alg has no key is a misconfiguration of the OP.
  it('should answer 500 server_error when no ID Token key has the alg the client registered', async () => {
    const clientId = await confidentialClient({ idTokenSignedResponseAlg: 'ES256' });
    const code = await storedCode(clientId);

    const response = await post(clientId, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });

    expect(await answerOf(response)).toEqual({
      status: 500,
      cacheControl: 'no-store',
      pragma: 'no-cache',
      body: { error: 'server_error', error_description: 'No ID Token signing key registered for alg "ES256"' },
    });
  });

  it('should answer 503 server_error with the CORS headers, and leave the code unused, when the signing keys cannot be loaded', async () => {
    const clientId = await confidentialClient();
    const code = await storedCode(clientId);
    vi.spyOn(signingKeyProvider(), 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));

    const response = await post(clientId, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });

    expect(response.status).toBe(503);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(TEST_ISSUER);
    expect(await response.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect((await stores.authCodeStore.get(code))?.used).toBe(false);
  });
});
