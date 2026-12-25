import { describe, expect, it } from 'vitest';
import { openBrowser, type Shown } from '../../../../test-support/browser';
import { formPost, providerDependencies, providerRequestOf, TEST_ISSUER } from '../../../../test-support/context';
import { decodeJwt } from '../../../../test-support/jwt';
import { codeLogin, codeLoginView } from '../../../../test-support/login-methods';
import { loginMethodViewsFor, type OidcProviderOptions } from '../../app';
import { registerClient } from '../../db/memory/clients';
import { registerUser } from '../../db/memory/users';
import { loginGoogleRoute } from '../../features/google-login/endpoints/login-google/pages';
import type { LoginPolicy } from '../../login-policy';
import { acrResolver, edge } from '../../provider';
import { tokenRoute } from '../token/pipeline';
import { passwordLogin } from './password-login';

// The steps of a login are the same files as in apps/hono, where the tests
// beside them cover each step. These tests cover what Next.js puts around the
// steps: its pages, its routes and the acrResolver of provider.ts.

const REDIRECT_URI = 'https://rp.example.com/callback';
/** RFC 7636 Appendix B: the example code_verifier and its S256 code_challenge. */
const CODE_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CODE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const CLIENT_ID = 'rp-1';
/** The client the loginPolicy asks for a second method. */
const PAYMENTS = 'payments';
const ACR = 'urn:example:login';

/** The client payments needs the code besides the first method. */
const codeForPayments: LoginPolicy = ({ clientId, completed }) =>
  clientId !== PAYMENTS || completed.some(({ method }) => method === 'code') ? { complete: true } : { next: ['code'] };

/** The provider with alice and two clients, a code for the client payments, and a browser on it. */
async function setUp(options: Partial<OidcProviderOptions> = {}) {
  const { deps, db } = await providerDependencies({
    options: { loginMethods: [passwordLogin, codeLogin], loginPolicy: codeForPayments, acrResolver, ...options },
  });
  await registerUser(db, { sub: 'alice', password: 'correct-password' });
  for (const clientId of [CLIENT_ID, PAYMENTS]) {
    await registerClient(db, {
      clientId,
      redirectUris: [REDIRECT_URI],
      responseTypes: ['code', 'id_token', 'code id_token'],
      grantTypes: ['authorization_code', 'implicit'],
      tokenEndpointAuthMethods: ['none'],
    });
  }
  const browser = openBrowser(deps, loginMethodViewsFor({ loginMethodViews: [codeLoginView] }));

  return {
    deps,
    browser,
    /** Send the authorization request of a client. */
    authorize: (clientId: string, overrides: Record<string, string> = {}): Promise<Shown> =>
      browser.open(
        `/authorize?${new URLSearchParams({
          response_type: 'code',
          client_id: clientId,
          redirect_uri: REDIRECT_URI,
          scope: 'openid',
          state: 'state-1',
          nonce: 'nonce-1',
          acr_values: ACR,
          code_challenge: CODE_CHALLENGE,
          code_challenge_method: 'S256',
          ...overrides,
        })}`,
      ),
    enterPassword: (shown: Shown) =>
      browser.submit(shown, 'value="password"', { username: 'alice', password: 'correct-password' }),
    enterCode: (shown: Shown) => browser.submit(shown, 'value="code"', { code: '123456' }),
    approve: (shown: Shown) => browser.submit(shown, 'value="approve"', { action: 'approve' }),
    /** The claims of the ID Token the client gets for the code of an authorization response. */
    async claimsOfCode({ response }: Shown, clientId: string): Promise<Record<string, unknown>> {
      const request = formPost('/token', {
        grant_type: 'authorization_code',
        code: response['code'] ?? '',
        redirect_uri: REDIRECT_URI,
        client_id: clientId,
        code_verifier: CODE_VERIFIER,
      });
      const { body } = await tokenRoute.handlers.POST({ request: providerRequestOf(request), deps, edge });
      return decodeJwt((JSON.parse(String(body)) as { id_token: string }).id_token).payload;
    },
  };
}

/** The ids of the login methods whose form the page shows. */
function formsOn({ html }: Shown): string[] {
  return [...html.matchAll(/name="login_method" value="([^"]*)"/g)].map(([, id = '']) => id);
}

describe('Login from the authorization request to the ID Token', () => {
  // OIDC Core 1.0 §3.1.2.3 / §2: amr names every method the End-User was authenticated with.
  it('should sign the End-User in with a password and a code, and name both in the ID Token', async () => {
    const { authorize, enterPassword, enterCode, approve, claimsOfCode } = await setUp();

    const first = await authorize(PAYMENTS);
    const second = await enterPassword(first);
    const consent = await enterCode(second);
    const back = await approve(consent);

    expect([first, second, consent, back].map(({ path }) => path)).toEqual(['/login', '/login', '/consent', REDIRECT_URI]);
    expect([formsOn(first), formsOn(second)]).toEqual([['password', 'code'], ['code']]);
    expect(await claimsOfCode(back, PAYMENTS)).toMatchObject({ sub: 'alice', acr: ACR, amr: ['pwd', 'otp'] });
  });

  // OIDC Core 1.0 §3.1.2.3: a browser with an OP session is not asked again for what it already proved.
  it('should ask a browser with an OP session only for the method it lacks', async () => {
    const { authorize, enterPassword, enterCode, approve, claimsOfCode } = await setUp();
    const signedIn = await approve(await enterPassword(await authorize(CLIENT_ID)));

    const silent = await authorize(PAYMENTS, { prompt: 'none' });
    const stepUp = await authorize(PAYMENTS);
    const back = await approve(await enterCode(stepUp));
    const silentAgain = await authorize(PAYMENTS, { prompt: 'none' });
    const reused = await authorize(CLIENT_ID);

    expect(await claimsOfCode(signedIn, CLIENT_ID)).toMatchObject({ amr: ['pwd'] });
    // OIDC Core 1.0 §3.1.2.1: prompt=none shows no screen, so a missing method is login_required.
    expect(silent.response).toMatchObject({ error: 'login_required' });
    expect([stepUp.path, formsOn(stepUp)]).toEqual(['/login', ['code']]);
    for (const [shown, clientId] of [[back, PAYMENTS], [silentAgain, PAYMENTS], [reused, CLIENT_ID]] as const) {
      expect(await claimsOfCode(shown, clientId)).toMatchObject({ sub: 'alice', amr: ['pwd', 'otp'] });
    }
  });

  // OIDC Core 1.0 §3.2.2.10 / §3.3.2.11: the ID Token of the authorization response has the same acr and amr.
  it.each(['id_token', 'code id_token'])(
    'should name the methods in the ID Token of the authorization response (response_type=%s)',
    async (responseType) => {
      const { authorize, enterPassword, enterCode, approve } = await setUp();

      const login = await authorize(PAYMENTS, { response_type: responseType });
      const back = await approve(await enterCode(await enterPassword(login)));

      expect(back.path).toBe(REDIRECT_URI);
      expect(decodeJwt(back.response['id_token'] ?? '').payload).toMatchObject({
        sub: 'alice',
        nonce: 'nonce-1',
        acr: ACR,
        amr: ['pwd', 'otp'],
      });
    },
  );

  it('should go on with the code after a Google login', async () => {
    const now = Math.floor(Date.now() / 1000);
    let nonce = '';
    const { deps, browser, authorize, enterCode, approve, claimsOfCode } = await setUp({
      config: { issuer: TEST_ISSUER, googleLogin: { clientId: 'google-client' } },
      // Stands in for google-auth-library, which checks the signature with the keys of Google.
      googleIdTokenVerifier: {
        verify: async () => ({
          iss: 'https://accounts.google.com',
          aud: 'google-client',
          sub: 'google-sub-1',
          iat: now,
          exp: now + 3600,
          nonce,
        }),
      },
    });
    const login = await authorize(PAYMENTS);
    nonce = /data-nonce="([^"]*)"/.exec(login.html)?.[1] ?? '';

    const callback = formPost(
      '/login/google',
      { credential: 'google-id-token', g_csrf_token: 'csrf-1' },
      { Cookie: 'g_csrf_token=csrf-1' },
    );
    const { headers } = await loginGoogleRoute.handlers.POST({ request: providerRequestOf(callback), deps, edge });
    const second = await browser.open(headers['Location'] ?? '');
    const back = await approve(await enterCode(second));

    expect([second.path, formsOn(second)]).toEqual(['/login', ['code']]);
    expect(await claimsOfCode(back, PAYMENTS)).toMatchObject({ acr: ACR, amr: ['otp'] });
  });
});
