import { request as httpRequest, type RequestOptions } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { cookieHeaderOf } from '../test-support/browser-flows.js';
import { authorizationParams, authorizePath, registerTestClient } from '../test-support/authorize.js';
import { registerClient } from '../oidc-provider/db/memory/clients.js';
import { buildClearedTransactionCookie } from '../oidc-provider/cookies.js';
import { createEmptyDatabase, type MemoryDatabase } from '../oidc-provider/db/memory/database.js';
import { createProviderStores } from '../oidc-provider/db/memory/stores.js';
import { registerUser } from '../oidc-provider/db/memory/users.js';
import type { ProviderRequest } from '../oidc-provider/http.js';
import { CLIENT_SECRET, confidentialClient, REDIRECT_URI } from '../test-support/token.js';
import {
  hiddenValueOf,
  listen,
  PROVIDER_PATH_PREFLIGHTS,
  providerOptions,
  type LocalServer,
} from '../test-support/web.js';
import { applyOidc } from './express.js';

const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

let server: LocalServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

/** An Express app with the provider applied on db, served on a local port; returns its origin. */
async function serve(db: MemoryDatabase = createEmptyDatabase()): Promise<string> {
  const app = express();
  applyOidc(app, await providerOptions(db));
  server = await listen(app);
  return server.url;
}

/** Send a request with node:http, which sends a header with several values as several field lines, and wait for its answer. */
function requestRaw(url: string, options: RequestOptions, body: string): Promise<void> {
  return new Promise((resolve, reject) => {
    httpRequest(url, options, (response) => response.resume().on('end', resolve)).on('error', reject).end(body);
  });
}

describe('applyOidc', () => {
  describe('Mounted paths', () => {
    it.each(PROVIDER_PATH_PREFLIGHTS)(
      'should hand OPTIONS $path to the provider',
      async ({ path, status, allow, allowOrigin }) => {
        const origin = await serve();

        const response = await fetch(origin + path, {
          method: 'OPTIONS',
          headers: { Origin: 'https://rp.example.com', 'Access-Control-Request-Method': 'POST' },
        });

        expect({
          status: response.status,
          allow: response.headers.get('Allow'),
          allowOrigin: response.headers.get('Access-Control-Allow-Origin'),
        }).toEqual({ status, allow, allowOrigin });
      },
    );

    it('should leave a path the provider does not serve to the Express app', async () => {
      const app = express();
      applyOidc(app, await providerOptions(createEmptyDatabase()));
      app.get('/health', (_req, res) => {
        res.send('ok');
      });
      server = await listen(app);

      const response = await fetch(server.url + '/health');

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('ok');
    });
  });

  describe('Discovery', () => {
    // OIDC Discovery 1.0 §3: the endpoints are built on the configured issuer, not the request's origin.
    it('should answer discovery with the configured issuer', async () => {
      const origin = await serve();

      const response = await fetch(origin + '/.well-known/openid-configuration');

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
      expect(await response.json()).toMatchObject({
        issuer: 'https://op.example.com',
        authorization_endpoint: 'https://op.example.com/authorize',
        token_endpoint: 'https://op.example.com/token',
        jwks_uri: 'https://op.example.com/.well-known/jwks.json',
      });
    });
  });

  describe('Request bodies', () => {
    // RFC 6749 §2.3.1: client_secret_post sends the credentials in the form body.
    it('should pass a form POST body intact to the token endpoint', async () => {
      const db = createEmptyDatabase();
      await registerClient(db, confidentialClient({ tokenEndpointAuthMethods: ['client_secret_post'] }));
      const origin = await serve(db);

      const response = await fetch(origin + '/token', {
        method: 'POST',
        headers: FORM,
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: 'unknown-code',
          redirect_uri: REDIRECT_URI,
          client_id: 'client-1',
          client_secret: CLIENT_SECRET,
        }),
      });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_grant', error_description: 'Authorization code not found' });
    });

    // RFC 9110 §9.3.1: content of a GET has no defined meaning, so the provider does not wait for it.
    it('should answer a GET without waiting for the body it announces', async () => {
      const origin = await serve();

      const status = await new Promise((resolve, reject) => {
        const request = httpRequest(origin + '/userinfo', { headers: { Authorization: 'Bearer unknown', 'Content-Length': '10' } }, (response) => {
          resolve(response.statusCode);
          request.destroy();
        });
        request.on('error', reject).flushHeaders();
      });

      expect(status).toBe(401);
    });

    // RFC 6749 §5.2: a client that fails authentication gets invalid_client with 401.
    it('should answer the JSON error of the provider for a client that fails authentication', async () => {
      const origin = await serve();

      const response = await fetch(origin + '/token', {
        method: 'POST',
        headers: FORM,
        body: new URLSearchParams({ grant_type: 'authorization_code', code: 'c-1', client_id: 'nobody' }),
      });

      expect(response.status).toBe(401);
      expect(response.headers.get('Content-Type')).toBe('application/json');
      expect(response.headers.get('WWW-Authenticate')).toBe('Basic realm="Client Authentication"');
      expect(await response.json()).toEqual({ error: 'invalid_client', error_description: 'Client authentication failed' });
    });

    // RFC 7591 §3.1: the client metadata is sent as a JSON body.
    it('should pass a JSON body intact to the registration endpoint', async () => {
      const origin = await serve();

      const response = await fetch(origin + '/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ redirect_uris: ['https://rp.example.com/registered'] }),
      });

      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({
        redirect_uris: ['https://rp.example.com/registered'],
        token_endpoint_auth_method: 'client_secret_basic',
        grant_types: ['authorization_code'],
        response_types: ['code'],
      });
    });
  });

  describe('Request bodies the app reads first', () => {
    it('should serve a form POST when the body parser of the app comes after applyOidc()', async () => {
      const app = express();
      applyOidc(app, await providerOptions(createEmptyDatabase()));
      app.use(express.urlencoded());
      server = await listen(app);

      const response = await fetch(server.url + '/token', { method: 'POST', headers: FORM, body: 'client_id=nobody' });

      expect(await response.json()).toMatchObject({ error: 'invalid_request' });
    });

    // The body of a request can be read once, so the provider must not take the empty rest for the request.
    it('should hand an error that names the cause to the app when a body parser came before applyOidc()', async () => {
      const errors: unknown[] = [];
      const app = express();
      app.use(express.urlencoded());
      applyOidc(app, await providerOptions(createEmptyDatabase()));
      app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
        errors.push(error);
        res.sendStatus(500);
      });
      server = await listen(app);

      const response = await fetch(server.url + '/token', { method: 'POST', headers: FORM, body: 'client_id=nobody' });

      expect(response.status).toBe(500);
      expect(errors).toEqual([new Error('The body of the request was already read: call applyOidc() before app.use() of a body parser')]);
    });
  });

  describe('Requests and answers of the provider', () => {
    // RFC 9110 §5.3: repeated field lines combine into one, comma-separated, in order.
    it('should hand the method, the query, the headers and the body to the provider', async () => {
      const seen: ProviderRequest[] = [];
      const db = createEmptyDatabase();
      const app = express();
      applyOidc(app, {
        ...(await providerOptions(db)),
        storage: (request) => {
          seen.push(request);
          return createProviderStores(db);
        },
      });
      server = await listen(app);

      await requestRaw(server.url + '/token?a=1&a=2', { method: 'POST', headers: { ...FORM, 'X-Tag': ['one', 'two'] } }, 'client_id=nobody');

      expect(seen).toEqual([
        {
          method: 'POST',
          query: '?a=1&a=2',
          headers: expect.objectContaining({ 'content-type': 'application/x-www-form-urlencoded', 'x-tag': 'one, two' }),
          readBody: expect.any(Function),
        },
      ]);
    });

    it('should serve the paths of the provider below the path the app is mounted on', async () => {
      const mounted = express();
      applyOidc(mounted, await providerOptions(createEmptyDatabase()));
      const app = express();
      app.use('/op', mounted);
      server = await listen(app);

      const response = await fetch(server.url + '/op/session/check/origin?client_id=c-1&origin=https%3A%2F%2Frp.example.com');

      expect(response.status).toBe(403);
    });

    it('should send a text body whole, with its length in bytes', async () => {
      const origin = await serve();

      const response = await fetch(origin + '/device/approve', { method: 'POST', headers: FORM, body: new URLSearchParams({ user_code: 'あ' }) });
      const html = await response.text();

      expect(html).toMatch(/value="あ"[\s\S]*<\/html>$/);
      expect(response.headers.get('Content-Length')).toBe(String(Buffer.byteLength(html)));
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
      expect(response.headers.get('ETag')).toBeNull();
    });
  });

  describe('Feature sub-paths', () => {
    // RFC 8628 §3.3 / §5.1: an unknown user_code re-renders the entry form with the code posted.
    it('should hand POST /device/approve to the device flow with its form body', async () => {
      const origin = await serve();

      const response = await fetch(origin + '/device/approve', {
        method: 'POST',
        headers: FORM,
        body: new URLSearchParams({ user_code: 'WXYZ-WXYZ', csrf_token: 't', decision: 'approve' }),
      });
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=UTF-8');
      expect(html).toContain('<p style="color: red;">The code is invalid or has expired</p>');
      expect(html).toContain('name="user_code" value="WXYZ-WXYZ"');
    });

    // /login is a path of the provider too, registered before /login/google.
    it('should hand POST /login/google to the google-login endpoint rather than to /login', async () => {
      const origin = await serve();

      const response = await fetch(origin + '/login/google', {
        method: 'POST',
        headers: FORM,
        body: new URLSearchParams({ credential: 'id-token', g_csrf_token: 'csrf' }),
      });

      expect(response.status).toBe(404);
      expect(await response.text()).toContain('<p>not_found</p><p>Google login is not configured</p>');
    });
  });

  describe('Cookies', () => {
    // OIDC Core 1.0 §3.1.2.3: /authorize hands the transaction to the login step in a cookie.
    it('should keep the Set-Cookie header and the issuer-based Location of a redirect', async () => {
      const db = createEmptyDatabase();
      await registerTestClient(db);
      const origin = await serve(db);

      const response = await fetch(origin + authorizePath(authorizationParams()), { redirect: 'manual' });

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe(`https://op.example.com/login?transaction_id=${response.headers.getSetCookie()[0]?.split(';')[0]?.split('=')[1]}`);
      expect(response.headers.getSetCookie()).toEqual([
        expect.stringMatching(/^__Host-oidc_txn=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=600$/),
      ]);
    });

    // RFC 6265 §3: a login that /ciba asked for sets the OP session and clears its transaction, two Set-Cookie headers.
    it('should keep several Set-Cookie headers of one response apart', async () => {
      const db = createEmptyDatabase();
      await registerUser(db, { sub: 'alice', password: 'correct-password' });
      const origin = await serve(db);
      const entry = await fetch(origin + '/ciba', { redirect: 'manual' });
      const loginUrl = origin + '/login' + new URL(entry.headers.get('Location') ?? '').search;
      const cookie = cookieHeaderOf(entry.headers.getSetCookie());
      const form = await (await fetch(loginUrl, { headers: { Cookie: cookie } })).text();

      const response = await fetch(loginUrl, {
        method: 'POST',
        redirect: 'manual',
        headers: { ...FORM, Cookie: cookie },
        body: new URLSearchParams({
          transaction_id: hiddenValueOf(form, 'transaction_id'),
          csrf_token: hiddenValueOf(form, 'csrf_token'),
          username: 'alice',
          password: 'correct-password',
        }),
      });

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('https://op.example.com/ciba');
      expect(response.headers.getSetCookie()).toEqual([
        expect.stringMatching(/^session_id=[A-Za-z0-9_-]{43}; HttpOnly; Secure; SameSite=Lax; Path=\/$/),
        buildClearedTransactionCookie(),
      ]);
    });
  });
});
