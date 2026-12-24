import { buildTransactionPath } from '../../../../core';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../../../../endpoints/handler';
import { redirectToErrorPage } from '../../../../pages/error-redirect';
import { redirectWithCookies } from '../../../../pages/respond';
import { googleLoginCallbackOf } from '../../request';
import { completeGoogleLogin } from './pipeline';

/**
 * EXTENSION (google-login) — Google login callback (login_uri) - POST
 *
 * completeGoogleLogin() (pipeline.ts) verifies the posted ID token and
 * establishes the OP session exactly like a password login; this handler only
 * continues to the consent step or to the OP's error page (app/oidc-error).
 *
 * The transaction cookie does not come along: Google's POST is a cross-site
 * navigation, so the browser withholds SameSite=Lax cookies. The single-use
 * nonce stands in for it — it was issued on the login page, which only the
 * browser holding the cookie could load. The consent step that follows is a
 * plain navigation again and reads the cookie as usual.
 *
 * The file is named pages.ts, not page.ts: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
export const loginGoogleRoute = { path: '/login/google', handlers: { POST: signInWithGoogle } } satisfies ProviderRoute;

/**
 * Google が送った ID トークンでログインし、同意画面へリダイレクトする（`POST /login/google`）。
 *
 * `completeGoogleLogin()` の結果が `authenticated` なら、OP のセッションの Cookie を付けて `/consent` へ 302 でリダイレクトする。
 * 検証（CSRF の Cookie、ID トークン、`nonce`、設定したときは `hd` と `email_verified`）に失敗したときと、トランザクションがないか期限切れのときは、OP のエラー画面へ 303 でリダイレクトする。
 * `config.googleLogin` が設定されていなければ、Google でのログインは始まらないので、このコールバックはないものとして 404 で応答する。
 * URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
 */
async function signInWithGoogle({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const outcome = await completeGoogleLogin(deps, await googleLoginCallbackOf(request));
  if (outcome.kind === 'not_configured') return toResponse({ status: 404 });
  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
  );
}
