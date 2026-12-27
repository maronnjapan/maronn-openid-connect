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

const CONFIG = `import { raw } from 'hono/html';
import { defineSteps } from './step-values.js';
import { denyBlocked, Limit, record, RESPONSES } from './policy.js';

declare module './step-values.js' {
  interface StepResults { tenant?: string }
}

export default defineSteps({
  '/authorize': {
    'validate-request': [
      { run: ({ clientId, loginHint }) => (loginHint === 'closed' ? { status: 403, body: { closed: clientId } } : undefined), canRespond: true },
    ],
  },
  '/token': {
    'authenticate-client': [({ clientId }) => ({ tenant: clientId + '-tenant' }), ({ results }) => record('same step', results.tenant)],
    'require-sender-constraint': [
      { run: ({ results }) => denyBlocked(results.tenant), canRespond: true },
      ({ clientId }) => (clientId === 'forgotten' ? { status: 403 } as object : undefined),
      { run: ({ clientId }) => RESPONSES[clientId]?.(), canRespond: true },
      new Limit(9),
    ],
  },
  '/login': {
    'load-transaction': [({ clientId }) => ({ client: clientId })],
    'describe-login-screen': [
      { run: ({ loginHint }) => (loginHint === 'moved' ? { status: 302, headers: { Location: 'https://login.example.com/' } } : undefined), canRespond: true },
      ({ results }) => record('screen', results.client),
    ],
    'authenticate-user': [
      { run: ({ subject, results }) => (subject === 'guest' ? { status: 403, body: { subject, ...results } } : { checked: true }), canRespond: true },
      ({ loginMethod, subject }) => (subject === 'bob' ? record('method', loginMethod) : undefined),
    ],
    'record-login-failure': [({ remainingAttempts }) => record('failure', remainingAttempts)],
    'hand-off-to-consent': [({ results }) => record('signed in', results.checked)],
  },
  '/consent': {
    'describe-consent-screen': [{ run: ({ loginHint }) => (loginHint === 'terms' ? { status: 302, headers: { Location: 'https://terms.example.com/' } } : undefined), canRespond: true }],
    'require-authenticated-subject': [{ run: ({ subject, scopes }) => (subject === 'limited' ? { status: 451, body: { scopes } } : undefined), canRespond: true }],
    'issue-authorization-code': [({ grantedScopes }) => record('granted', grantedScopes)],
  },
  '/logout': {
    'process-end-session-request': [{ run: ({ outcome }) => ({ status: 200, body: { outcome } }), canRespond: true }],
  },
  '/.well-known/openid-configuration': {
    'collect-signing-algorithms': [async () => undefined],
  },
  routes: [
    { path: '/acme/status', methods: ['GET'], run: ({ method }) => ({ status: 200, body: { method } }) },
    { path: '/acme/closed', methods: ['GET'], run: () => ({ status: 200, text: raw('<p>Closed</p>'), headers: { 'Content-Type': 'text/html' } }) },
    { path: '/acme/fetched', methods: ['GET'], run: () => RESPONSES.fetchresponse?.() },
  ],
});
`;

const POLICY = `export const records: unknown[][] = [];
export const record = (...entry: unknown[]): void => { records.push(entry); };
/** What a function of a client returns that is no response, though it may look like one. */
export const RESPONSES: Record<string, () => any> = {
  undefinedstatus: () => ({ status: undefined, body: { error: 'access_denied' } }),
  textstatus: () => ({ status: '403', body: { error: 'access_denied' } }),
  fetchresponse: () => Response.json({ error: 'access_denied' }, { status: 403 }),
};
export class Limit {
  readonly canRespond = true;
  constructor(private readonly max: number) {}
  run({ clientId }: { clientId: string }) { return clientId.startsWith('long') && clientId.length > this.max ? { status: 429 } : undefined; }
}
export const denyBlocked = (tenant?: string) => (tenant === 'blocked-tenant' ? { status: 403, body: { error: 'access_denied' } } : undefined);
`;

/** A login method of the user: a code for the End-User identified before, with its form. */
const CODE_LOGIN = `/** @jsxImportSource hono/jsx */
import type { LoginMethod } from './endpoints/login/login-method.js';
import { LoginMethodForm } from './endpoints/login/login-method-form.js';
import type { LoginMethodView } from './endpoints/login/login-method-view.js';

export const codeLogin: LoginMethod<object> = {
  id: 'code',
  describe: async (_deps, { subject }) => (subject === undefined ? undefined : {}),
  authenticate: async (_deps, { subject = '', form }) =>
    form['code'] === '123456' ? { kind: 'authenticated', subject, amr: ['otp'] } : { kind: 'failed' },
};
export const codeLoginView: LoginMethodView = {
  id: 'code',
  render: (_views, _display, input) => <LoginMethodForm {...input}><input name="code" /></LoginMethodForm>,
};
`;

describe('a generated provider with functions in steps.config.ts', () => {
  let dir: string;
  let records: unknown[][];
  const app = new Hono();

  beforeAll(async () => {
    mkdirSync(matrixRoot, { recursive: true });
    dir = mkdtempSync(join(matrixRoot, 'runtime-'));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const enabled = ['--enable', 'rp-initiated-logout'];
    run(['generate', 'hono', '-o', dir, ...enabled]);
    writeFileSync(join(dir, 'steps.config.ts'), CONFIG);
    writeFileSync(join(dir, 'policy.ts'), POLICY);
    writeFileSync(join(dir, 'code-login.tsx'), CODE_LOGIN);
    run(['generate', 'hono', '-o', dir, '--update', ...enabled]);
    log.mockRestore();
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { jsx: 'react-jsx', jsxImportSource: 'hono/jsx' } }));

    const { applyOidc } = await import(/* @vite-ignore */ join(dir, 'hono.ts'));
    ({ records } = await import(/* @vite-ignore */ join(dir, 'policy.ts')));
    const { passwordLogin } = await import(/* @vite-ignore */ join(dir, 'endpoints/login/password-login.ts'));
    const { codeLogin, codeLoginView } = await import(/* @vite-ignore */ join(dir, 'code-login.tsx'));
    const { createClientKeyResolver, createClientResolver, createDatabase, createProviderStores, registerClient, registerUser } = await import(/* @vite-ignore */ join(dir, 'db/index.ts'));
    const db = await createDatabase({});
    for (const clientId of ['allowed', 'blocked', 'forgotten', 'long-client-id', 'undefinedstatus', 'textstatus', 'fetchresponse']) {
      await registerClient(db, { clientId, clientSecret: SECRET, redirectUris: ['https://rp.example.com/cb'], grantTypes: ['client_credentials'], tokenEndpointAuthMethods: ['client_secret_post'] });
    }
    await registerClient(db, { clientId: 'web', clientSecret: SECRET, redirectUris: ['https://rp.example.com/cb'] });
    for (const sub of ['alice', 'bob', 'guest', 'limited']) await registerUser(db, { sub, preferred_username: sub, email: `${sub}@example.com`, password: 'correct' });
    const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    applyOidc(app, {
      config: { issuer: 'https://op.example.com' },
      signingKeyProvider: { getSigningKeys: async () => [{ keyId: 'k1', privateKey: pair.privateKey, publicJwk }] },
      storage: createProviderStores(db),
      clientResolver: createClientResolver(db),
      clientKeyResolver: createClientKeyResolver(db),
      loginMethods: [passwordLogin, codeLogin],
      loginMethodViews: [codeLoginView],
      loginPolicy: ({ subject, completed }: { subject: string; completed: ReadonlyArray<{ method: string }> }) =>
        subject === 'bob' && !completed.some(({ method }) => method === 'code') ? { next: ['code'] } : { complete: true },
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

  /** What a browser keeps between the screens. */
  class Browser {
    readonly cookies = new Map<string, string>();

    async open(url: string, form?: Record<string, string>): Promise<Response> {
      const { pathname, search } = new URL(url, 'https://op.example.com');
      const response = await app.request(pathname + search, {
        method: form === undefined ? 'GET' : 'POST',
        headers: { Cookie: [...this.cookies].map((pair) => pair.join('=')).join('; '), ...(form === undefined ? {} : { Origin: 'https://op.example.com', 'Sec-Fetch-Site': 'same-origin' }) },
        ...(form === undefined ? {} : { body: new URLSearchParams(form) }),
      });
      this.keep(response);
      return response;
    }

    keep(response: Response): void {
      for (const cookie of response.headers.getSetCookie()) {
        const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
        this.cookies.set(name, value);
      }
    }

    /** Fill the form of a screen in and send it. */
    async submit(screen: { url: string; html: string }, fields: Record<string, string>): Promise<Response> {
      const hidden = [...screen.html.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map((match) => [match[1] ?? '', match[2] ?? '']);
      return this.open(screen.url, { ...Object.fromEntries(hidden), ...fields });
    }
  }

  async function openLogin(loginHint = 'open') {
    const browser = new Browser();
    const authorized = await requestAuthorization(loginHint);
    browser.keep(authorized);
    const url = authorized.headers.get('Location') ?? '';
    const response = await browser.open(url);
    return { browser, response, screen: { url, html: await response.clone().text() } };
  }

  it('should go on to the next step when the functions return no response', async () => {
    const response = await requestToken('allowed');

    expect([response.status, Object.keys(await response.json())]).toEqual([200, expect.arrayContaining(['access_token'])]);
  });

  it('should answer with the response of a function that can respond, made from what an earlier one returned', async () => {
    const response = await requestToken('blocked');

    expect([response.status, await response.json()]).toEqual([403, { error: 'access_denied' }]);
  });

  it('should give what a function returns to the next one of the same step', async () => {
    records.length = 0;
    await requestToken('allowed');

    expect(records).toEqual([['same step', 'allowed-tenant']]);
  });

  it('should fail, not go on, when a function without canRespond returns a response', async () => {
    const response = await requestToken('forgotten');

    expect([response.status, await response.json()]).toEqual([500, { error: 'server_error' }]);
  });

  it.each(['undefinedstatus', 'textstatus', 'fetchresponse'])('should fail, not go on, when the status of what a function returns is no status (%s)', async (clientId) => {
    const response = await requestToken(clientId);

    expect([response.status, await response.json()]).toEqual([500, { error: 'server_error' }]);
  });

  it('should run the function of an instance on the instance', async () => {
    expect((await requestToken('long-client-id')).status).toBe(429);
  });

  it('should not run the function when the step before it fails', async () => {
    records.length = 0;

    expect([(await requestToken('blocked', 'wrong')).status, records]).toEqual([401, []]);
  });

  it('should answer an authorization request with the response of the function', async () => {
    const response = await requestAuthorization('closed');

    expect([response.status, await response.json(), (await requestAuthorization('open')).status]).toEqual([403, { closed: 'web' }, 302]);
  });

  it('should answer in place of the login screen', async () => {
    const { response } = await openLogin('moved');
    const { response: shown } = await openLogin();

    expect([response.status, response.headers.get('Location'), shown.status]).toEqual([302, 'https://login.example.com/', 200]);
  });

  it('should answer the login form with the response of the function, and sign nobody in', async () => {
    const { browser, screen } = await openLogin();
    const response = await browser.submit(screen, { username: 'guest', password: 'correct' });

    expect([response.status, await response.json(), response.headers.getSetCookie()]).toEqual([403, { subject: 'guest', client: 'web' }, []]);
  });

  it('should run a function after a failed login only when it failed', async () => {
    const { browser, screen } = await openLogin();
    records.length = 0;
    const failed = await browser.submit(screen, { username: 'alice', password: 'wrong' });
    const signedIn = await browser.submit(screen, { username: 'alice', password: 'correct' });

    expect([failed.status, signedIn.status, records]).toEqual([200, 302, [['failure', 4], ['screen', 'web'], ['signed in', true]]]);
  });

  it('should run a function after each login method of a login, and one after the login once', async () => {
    const { browser, screen } = await openLogin();
    records.length = 0;
    const url = (await browser.submit(screen, { username: 'bob', password: 'correct' })).headers.get('Location') ?? '';
    const html = await (await browser.open(url)).text();
    const signedIn = await browser.submit({ url, html }, { code: '123456' });

    expect([new URL(url).pathname, new URL(signedIn.headers.get('Location') ?? '').pathname]).toEqual(['/login', '/consent']);
    expect(records).toEqual([['method', 'password'], ['screen', 'web'], ['method', 'code'], ['signed in', true]]);
  });

  it('should answer in place of the consent screen', async () => {
    const { browser, screen } = await openLogin('terms');
    const response = await browser.open((await browser.submit(screen, { username: 'alice', password: 'correct' })).headers.get('Location') ?? '');

    expect([response.status, response.headers.get('Location')]).toEqual([302, 'https://terms.example.com/']);
  });

  it('should answer the consent form with the response of the function, and issue no code', async () => {
    const consentOf = async (username: string) => {
      const { browser, screen } = await openLogin();
      const url = (await browser.submit(screen, { username, password: 'correct' })).headers.get('Location') ?? '';
      const html = await (await browser.open(url)).text();
      records.length = 0;
      return browser.submit({ url, html }, { action: 'approve' });
    };
    const limited = await consentOf('limited');

    expect([limited.status, await limited.json(), records]).toEqual([451, { scopes: ['openid'] }, []]);
    expect([new URL((await consentOf('alice')).headers.get('Location') ?? '').searchParams.has('code'), records]).toEqual([true, [['granted', ['openid']]]]);
  });

  it('should answer in place of a screen whose page calls the step', async () => {
    const response = await app.request('/logout');

    expect([response.status, await response.json()]).toEqual([200, { outcome: 'confirmation' }]);
  });

  it('should run a function in the discovery endpoint', async () => {
    const response = await app.request('/.well-known/openid-configuration');

    expect([response.status, readFileSync(join(dir, 'endpoints/discovery/pipeline.ts'), 'utf8').includes("['collect-signing-algorithms'], {}, results)")]).toEqual([200, true]);
  });

  it('should serve the added route with its methods only', async () => {
    const response = await app.request('/acme/status');

    expect([await response.json(), (await app.request('/acme/status', { method: 'POST' })).status]).toEqual([{ method: 'GET' }, 405]);
  });

  // raw() and html`` of Hono make a String object, which the res.end() of Express does not take.
  it('should send the HTML of Hono as a plain string', async () => {
    const { checkedResponse } = await import(/* @vite-ignore */ join(dir, 'step-values.ts'));
    const response = await app.request('/acme/closed');

    expect([response.status, await response.text(), checkedResponse({ status: 200, text: new String('x') })]).toEqual([200, '<p>Closed</p>', { status: 200, text: 'x' }]);
  });

  it('should fail when an added route returns a Response of the Fetch API, whose body it cannot send', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await app.request('/acme/fetched');
    error.mockRestore();

    expect([response.status, await response.text()]).toEqual([500, 'Internal Server Error']);
  });
});
