import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../index.js';

/**
 * A generated Hono provider with functions in steps.config.ts, answering
 * requests. It is generated under the package (.matrix/ is not in git), where
 * the imports of the generated code find hono.
 */
const matrixRoot = fileURLToPath(new URL('../../.matrix/', import.meta.url));
const SECRET = 'secret-secret-secret-secret-1234';

const CONFIG = [
  "import { defineSteps } from './step-values.js';",
  "import { denyBlocked } from './policy.js';",
  '',
  'export default defineSteps({',
  "  '/authorize': {",
  "    'validate-request': [({ clientId, loginHint }) => (loginHint === 'closed' ? { status: 403, body: { closed: clientId } } : undefined)],",
  '  },',
  "  '/token': {",
  "    'authenticate-client': [({ clientId }) => denyBlocked(clientId)],",
  '  },',
  "  '/.well-known/openid-configuration': {",
  "    'collect-signing-algorithms': [async () => undefined],",
  '  },',
  "  routes: [{ path: '/acme/status', methods: ['GET'], run: ({ method }) => ({ status: 200, body: { method } }) }],",
  '});',
  '',
].join('\n');

const POLICY = "export const denyBlocked = (client: string) => (client === 'blocked' ? { status: 403, body: { error: 'access_denied' } } : undefined);\n";

describe('a generated provider with functions in steps.config.ts', () => {
  let dir: string;
  const app = new Hono();

  beforeAll(async () => {
    mkdirSync(matrixRoot, { recursive: true });
    dir = mkdtempSync(join(matrixRoot, 'runtime-'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['generate', 'hono', '-o', dir]);
    writeFileSync(join(dir, 'steps.config.ts'), CONFIG);
    writeFileSync(join(dir, 'policy.ts'), POLICY);
    run(['generate', 'hono', '-o', dir, '--update']);
    log.mockRestore();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { jsx: 'react-jsx', jsxImportSource: 'hono/jsx' } }));

    const { applyOidc } = await import(/* @vite-ignore */ join(dir, 'hono.ts'));
    const { createClientKeyResolver, createClientResolver, createDatabase, createProviderStores, registerClient } = await import(/* @vite-ignore */ join(dir, 'db/index.ts'));
    const db = await createDatabase({});
    for (const clientId of ['allowed', 'blocked']) {
      await registerClient(db, { clientId, clientSecret: SECRET, redirectUris: ['https://rp.example.com/cb'], grantTypes: ['client_credentials'], tokenEndpointAuthMethods: ['client_secret_post'] });
    }
    await registerClient(db, { clientId: 'web', clientSecret: SECRET, redirectUris: ['https://rp.example.com/cb'] });
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    applyOidc(app, {
      config: { issuer: 'https://op.example.com' },
      signingKeyProvider: { getSigningKeys: async () => [{ keyId: 'k1', privateKey: pair.privateKey, publicJwk }] },
      storage: createProviderStores(db),
      clientResolver: createClientResolver(db),
      clientKeyResolver: createClientKeyResolver(db),
    });
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function requestToken(clientId: string, clientSecret = SECRET) {
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret });
    return app.request('/token', { method: 'POST', body });
  }

  function requestAuthorization(loginHint: string) {
    const query = new URLSearchParams({
      response_type: 'code', client_id: 'web', redirect_uri: 'https://rp.example.com/cb', scope: 'openid', login_hint: loginHint,
      code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256',
    });
    return app.request(`/authorize?${query}`);
  }

  it('should go on to the next step when the function returns undefined', async () => {
    const response = await requestToken('allowed');

    expect([response.status, Object.keys(await response.json())]).toEqual([200, expect.arrayContaining(['access_token'])]);
  });

  it('should answer with the response the function returns', async () => {
    const response = await requestToken('blocked');

    expect([response.status, await response.json()]).toEqual([403, { error: 'access_denied' }]);
  });

  it('should not run the function when the step before it fails', async () => {
    expect((await requestToken('blocked', 'wrong')).status).toBe(401);
  });

  it('should answer an authorization request with the response of the function', async () => {
    const response = await requestAuthorization('closed');

    expect([response.status, await response.json(), (await requestAuthorization('open')).status]).toEqual([403, { closed: 'web' }, 302]);
  });

  it('should run a function in the discovery endpoint', async () => {
    const response = await app.request('/.well-known/openid-configuration');

    expect([response.status, readFileSync(join(dir, 'endpoints/discovery/pipeline.ts'), 'utf8').includes('await run({})')]).toEqual([200, true]);
  });

  it('should serve the added route with its methods only', async () => {
    const response = await app.request('/acme/status');

    expect([await response.json(), (await app.request('/acme/status', { method: 'POST' })).status]).toEqual([{ method: 'GET' }, 405]);
  });
});
