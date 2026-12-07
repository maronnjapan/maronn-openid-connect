import { GOOGLE_CREDENTIAL_PARAM, GOOGLE_CSRF_TOKEN_PARAM } from '@maronn-openid-connect/google-login';
import { Hono } from 'hono';
import { dependenciesOf } from '../../../../endpoints/handler.js';
import { consentScreenUrl } from '../../../../endpoints/login/page.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { redirectWithCookies } from '../../../../pages/respond.js';
import { completeGoogleLogin } from './pipeline.js';

/**
 * EXTENSION (google-login) — Google login callback (login_uri) - POST
 *
 * completeGoogleLogin() (pipeline.ts) verifies the posted ID token and
 * establishes the OP session exactly like a password login; this handler
 * answers 404 while Google login is not configured, reads the form, and
 * continues to the consent step or shows the error page.
 */
export const loginGooglePage = new Hono<{ Variables: Record<string, any> }>();

loginGooglePage.post('/', async (c) => {
  const deps = dependenciesOf(c);
  const { googleLogin } = deps.config;
  // `config.googleLogin` がなければ Google でのログインは始まらないので、このコールバックはないものとして、フォームを読まずに 404 で応答する。
  if (!googleLogin) {
    return renderErrorPage(c, {
      error: 'not_found',
      errorDescription: 'Google login is not configured',
      statusCode: 404,
    });
  }
  const body = await c.req.parseBody();
  const outcome = await completeGoogleLogin(deps, googleLogin, c.req.raw, {
    credential: textOf(body[GOOGLE_CREDENTIAL_PARAM]),
    csrfToken: textOf(body[GOOGLE_CSRF_TOKEN_PARAM]),
  });
  if (outcome.kind === 'error') return renderErrorPage(c, outcome);
  return redirectWithCookies(consentScreenUrl(deps, outcome.transactionId), outcome.cookies);
});

/**
 * フォームの値が文字列ならそのまま返す。
 *
 * 値がないときと、文字列でないとき（ファイルのパート）は `undefined` を返し、検証のステップがないものとして拒否する。
 */
function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
