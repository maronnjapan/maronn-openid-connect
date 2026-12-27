import { describe, expect, it } from 'vitest';
import {
  authorizationParams,
  authorizePath,
  CLIENT_ID,
  REDIRECT_URI,
} from '../../../test-support/authorize.js';
import { formsOn, openBrowser, signIn, type Browser, type Page } from '../../../test-support/browser.js';
import { createTestApp, formPost, TEST_ISSUER } from '../../../test-support/context.js';
import { createMapKvDatabase, createSqliteDatabase } from '../../../test-support/databases.js';
import { rs256Key, staticKeyProvider } from '../../../test-support/keys.js';
import {
  createAuthenticator,
  emailCodeLogin,
  emailCodeLoginView,
  passkeyLogin,
  passkeyLoginView,
  totpCode,
  totpLogin,
  totpLoginView,
} from '../../../test-support/login-methods.js';
import { decodeJwt } from '../../../test-support/screens.js';
import type { AcrResolver } from '../../core/index.js';
import type { OidcProviderOptions } from '../../app.js';
import type { ClientRegistration } from '../../config.js';
import * as kv from '../../db/kv/index.js';
import * as memory from '../../db/memory/index.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import * as sql from '../../db/sql/index.js';
import type { LoginPolicy } from '../../login-policy.js';
import { passwordLogin } from './password-login.js';

/** RFC 7636 Appendix B: the code_verifier of the code_challenge authorizationParams() sends. */
const CODE_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CLIENT_SECRET = 'client-secret-value';
const TOTP_SECRET = 'secret-of-alice';
/** The client the loginPolicy of these tests asks for a second method. */
const PAYMENTS = 'payments';
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
const CIBA_GRANT = 'urn:openid:params:grant-type:ciba';

const PASSWORD_FIELDS = { username: 'alice', password: 'correct-password' };

/** One implementation of db/ (memory, sql or kv), on a new database. */
const databases = {
  memory: () => bound(memory, createEmptyDatabase()),
  sql: () => bound(sql, createSqliteDatabase()),
  kv: () => bound(kv, createMapKvDatabase()),
};

function bound<Database>(
  implementation: {
    createProviderStores(db: Database): ReturnType<typeof memory.createProviderStores>;
    createClientResolver(db: Database): ReturnType<typeof memory.createClientResolver>;
    createClientKeyResolver(db: Database): ReturnType<typeof memory.createClientKeyResolver>;
    registerClient(db: Database, client: ClientRegistration): Promise<void>;
    registerUser(db: Database, user: { sub: string; password: string }): Promise<unknown>;
  },
  db: Database,
) {
  return {
    options: {
      storage: implementation.createProviderStores(db),
      clientResolver: implementation.createClientResolver(db),
      clientKeyResolver: implementation.createClientKeyResolver(db),
    } satisfies Partial<OidcProviderOptions>,
    registerClient: (client: ClientRegistration) => implementation.registerClient(db, client),
    registerUser: (user: { sub: string; password: string }) => implementation.registerUser(db, user),
  };
}

/** The provider app with alice, the test client and the client payments. */
async function providerWith(options: Partial<OidcProviderOptions>, database: keyof typeof databases = 'memory') {
  const db = databases[database]();
  await db.registerUser({ sub: 'alice', password: 'correct-password' });
  for (const clientId of [CLIENT_ID, PAYMENTS]) {
    await db.registerClient({
      clientId,
      clientSecret: CLIENT_SECRET,
      clientType: 'confidential',
      redirectUris: [REDIRECT_URI],
      grantTypes: ['authorization_code', DEVICE_GRANT, CIBA_GRANT],
      tokenEndpointAuthMethods: ['client_secret_basic'],
    });
  }
  return createTestApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    ...db.options,
    ...options,
    config: { issuer: TEST_ISSUER },
  });
}

type App = Awaited<ReturnType<typeof providerWith>>;

/** Send the authorization request of a client. */
function authorize(browser: Browser, overrides: Record<string, string> = {}): Promise<Page> {
  return browser.open(authorizePath(authorizationParams(overrides)));
}

/** Approve the consent screen. */
function approve(browser: Browser, page: Page): Promise<Page> {
  return browser.submit(page, 'value="approve"', { action: 'approve' });
}

/** Send a request of a client, authenticated with its secret, and return the parameters of the answer. */
async function requestAs(
  clientId: string,
  app: App,
  path: string,
  params: Record<string, string>,
): Promise<Record<string, string>> {
  const response = await app.request(
    formPost(path, params, { Authorization: `Basic ${btoa(`${clientId}:${CLIENT_SECRET}`)}` }),
  );
  return (await response.json()) as Record<string, string>;
}

/** The claims of the ID Token the client gets for the code of an authorization response. */
async function idTokenClaims(app: App, page: Page, clientId: string = CLIENT_ID): Promise<Record<string, unknown>> {
  const { id_token: idToken = '' } = await requestAs(clientId, app, '/token', {
    grant_type: 'authorization_code',
    code: page.response['code'] ?? '',
    redirect_uri: REDIRECT_URI,
    code_verifier: CODE_VERIFIER,
  });
  return decodeJwt(idToken).payload;
}

/** Name what the login used, as an OP decides it (acr values of its own, amr values of RFC 8176 §2). */
const acrResolver: AcrResolver = async ({ amr = [] }) =>
  amr.includes('pwd') && amr.includes('otp')
    ? { acr: 'urn:example:mfa', amr: [...amr, 'mfa'] }
    : { acr: 'urn:example:single', amr };

/** The client payments needs a TOTP code besides the first method. */
const totpForPayments: LoginPolicy = ({ clientId, completed }) =>
  clientId !== PAYMENTS || completed.some(({ method }) => method === 'totp') ? { complete: true } : { next: ['totp'] };

/** A password, and a TOTP code for the client payments. */
function passwordAndTotp(): Partial<OidcProviderOptions> {
  return {
    loginMethods: [passwordLogin, totpLogin({ alice: TOTP_SECRET })],
    loginMethodViews: [totpLoginView],
    loginPolicy: totpForPayments,
    acrResolver,
  };
}

describe('Login from the authorization request to the ID Token', () => {
  // OIDC Core 1.0 §3.1.2.3 / §2: the OP authenticates the End-User by any method, and amr names the ones it used.
  it.each<keyof typeof databases>(['memory', 'sql', 'kv'])(
    'should sign the End-User in with a password and a TOTP code, and hand both to the acrResolver (db/%s)',
    async (database) => {
      const app = await providerWith(passwordAndTotp(), database);
      const browser = openBrowser(app);

      const first = await authorize(browser, { client_id: PAYMENTS });
      const second = await signIn(browser, first, 'password', PASSWORD_FIELDS);
      const consent = await signIn(browser, second, 'totp', { code: totpCode(TOTP_SECRET) });
      const response = await approve(browser, consent);

      expect([first.path, second.path, consent.path, response.path]).toEqual(['/login', '/login', '/consent', REDIRECT_URI]);
      expect([formsOn(first), formsOn(second)]).toEqual([['password'], ['totp']]);
      expect(await idTokenClaims(app, response, PAYMENTS)).toMatchObject({
        sub: 'alice',
        acr: 'urn:example:mfa',
        amr: ['pwd', 'otp', 'mfa'],
      });
    },
  );

  // OIDC Core 1.0 §3.1.2.3: a browser with an OP session is not asked again for what it already proved.
  it.each<keyof typeof databases>(['memory', 'sql', 'kv'])(
    'should ask a browser with an OP session only for the method it lacks (db/%s)',
    async (database) => {
      const app = await providerWith(passwordAndTotp(), database);
      const browser = openBrowser(app);
      const consent = await signIn(browser, await authorize(browser), 'password', PASSWORD_FIELDS);
      const signedIn = await approve(browser, consent);

      const silent = await authorize(browser, { client_id: PAYMENTS, prompt: 'none' });
      const stepUp = await authorize(browser, { client_id: PAYMENTS });
      const paymentsConsent = await signIn(browser, stepUp, 'totp', { code: totpCode(TOTP_SECRET) });
      const response = await approve(browser, paymentsConsent);
      const silentAgain = await authorize(browser, { client_id: PAYMENTS, prompt: 'none' });
      const back = await authorize(browser);

      expect(await idTokenClaims(app, signedIn)).toMatchObject({ acr: 'urn:example:single', amr: ['pwd'] });
      // OIDC Core 1.0 §3.1.2.1: prompt=none shows no screen, so a missing method is login_required.
      expect(silent.response).toMatchObject({ error: 'login_required' });
      expect([stepUp.path, formsOn(stepUp)]).toEqual(['/login', ['totp']]);
      expect(await idTokenClaims(app, response, PAYMENTS)).toMatchObject({ sub: 'alice', amr: ['pwd', 'otp', 'mfa'] });
      expect(await idTokenClaims(app, silentAgain, PAYMENTS)).toMatchObject({ sub: 'alice', amr: ['pwd', 'otp', 'mfa'] });
      expect(await idTokenClaims(app, back)).toMatchObject({ sub: 'alice', amr: ['pwd', 'otp', 'mfa'] });
    },
  );

  it('should sign the End-User in with a passkey alone, without a password form', async () => {
    const alice = await createAuthenticator('alice', TEST_ISSUER);
    const app = await providerWith({
      loginMethods: [passkeyLogin([alice.passkey])],
      loginMethodViews: [passkeyLoginView],
      acrResolver,
    });
    const browser = openBrowser(app);

    const page = await authorize(browser);
    const challenge = /data-challenge="([^"]*)"/.exec(page.html)?.[1] ?? '';
    const response = await approve(
      browser,
      await signIn(browser, page, 'passkey', { credential: await alice.sign(challenge) }),
    );

    expect(formsOn(page)).toEqual(['passkey']);
    expect(page.html).not.toContain('type="password"');
    // RFC 8176 §2: swk (a key in software) and user (a user presence test).
    expect(await idTokenClaims(app, response)).toMatchObject({ sub: 'alice', amr: ['swk', 'user'] });
  });

  it('should sign the End-User in with a code sent by mail, which takes two pages', async () => {
    const sent: Array<{ email: string; code: string }> = [];
    const app = await providerWith({
      loginMethods: [passwordLogin, emailCodeLogin({ 'alice@example.com': 'alice' }, sent)],
      loginMethodViews: [emailCodeLoginView],
    });
    const browser = openBrowser(app);

    const first = await authorize(browser);
    const second = await signIn(browser, first, 'email-code', { email: 'alice@example.com' });
    const consent = await signIn(browser, second, 'email-code', { code: sent[0]?.code ?? '' });
    const response = await approve(browser, consent);

    expect(formsOn(first)).toEqual(['password', 'email-code']);
    expect(second.path).toBe('/login');
    expect(second.html).toContain('<input type="text" name="code" required=""/>');
    expect(await idTokenClaims(app, response)).toMatchObject({ sub: 'alice' });
  });

  // RFC 8628 §3.3: the End-User signs in on the way from the user code to the approval, as for an authorization request.
  it.each<keyof typeof databases>(['memory', 'sql', 'kv'])(
    'should ask for the password and the TOTP code before the approval of a device (db/%s)',
    async (database) => {
      const app = await providerWith(passwordAndTotp(), database);
      const browser = openBrowser(app);
      const { device_code: deviceCode = '', user_code: userCode = '' } = await requestAs(
        PAYMENTS,
        app,
        '/device_authorization',
        { scope: 'openid' },
      );

      const first = await browser.submit(await browser.open('/device'), 'user_code', { user_code: userCode });
      const second = await signIn(browser, first, 'password', PASSWORD_FIELDS);
      const approval = await signIn(browser, second, 'totp', { code: totpCode(TOTP_SECRET) });
      const completed = await browser.submit(approval, 'csrf_token', { decision: 'approve' });
      const tokens = await requestAs(PAYMENTS, app, '/token', { grant_type: DEVICE_GRANT, device_code: deviceCode });

      expect([first, second, approval, completed].map(({ path }) => path)).toEqual([
        '/login',
        '/login',
        '/device/approve',
        '/device/approve',
      ]);
      expect([formsOn(first), formsOn(second)]).toEqual([['password'], ['totp']]);
      expect(decodeJwt(tokens['id_token'] ?? '').payload).toMatchObject({
        sub: 'alice',
        acr: 'urn:example:mfa',
        amr: ['pwd', 'otp', 'mfa'],
      });
    },
  );

  // CIBA Core 1.0 §8: the End-User signs in on the authentication device, as for an authorization request.
  it.each<keyof typeof databases>(['memory', 'sql', 'kv'])(
    'should ask for the password and the TOTP code before the approval of a CIBA request (db/%s)',
    async (database) => {
      const app = await providerWith(passwordAndTotp(), database);
      const browser = openBrowser(app);
      const { auth_req_id: authReqId = '' } = await requestAs(PAYMENTS, app, '/backchannel_authentication', {
        scope: 'openid',
        login_hint: 'alice',
      });

      const first = await browser.open('/ciba');
      const second = await signIn(browser, first, 'password', PASSWORD_FIELDS);
      const listing = await signIn(browser, second, 'totp', { code: totpCode(TOTP_SECRET) });
      const completed = await browser.submit(listing, authReqId, { decision: 'approve' });
      const tokens = await requestAs(PAYMENTS, app, '/token', { grant_type: CIBA_GRANT, auth_req_id: authReqId });

      expect([first, second, listing, completed].map(({ path }) => path)).toEqual([
        '/login',
        '/login',
        '/ciba',
        '/ciba/approve',
      ]);
      expect([formsOn(first), formsOn(second)]).toEqual([['password'], ['totp']]);
      expect(decodeJwt(tokens['id_token'] ?? '').payload).toMatchObject({
        sub: 'alice',
        acr: 'urn:example:mfa',
        amr: ['pwd', 'otp', 'mfa'],
      });
    },
  );

  // The options of a provider that sets none of the login options.
  it('should end the login after the password without a loginPolicy, and put no amr in the ID Token by itself', async () => {
    const app = await providerWith({});
    const browser = openBrowser(app);

    const page = await authorize(browser);
    const response = await approve(browser, await signIn(browser, page, 'password', PASSWORD_FIELDS));
    const claims = await idTokenClaims(app, response);

    expect(formsOn(page)).toEqual(['password']);
    expect(claims).toMatchObject({ sub: 'alice' });
    expect(claims).not.toHaveProperty('amr');
  });
});
