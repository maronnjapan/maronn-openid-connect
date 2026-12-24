import { toResponse } from '../../../../endpoints/handler.js';
import { consentScreenUrl } from '../../../../endpoints/login/page.js';
import type { ProviderResponse } from '../../../../http.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { redirectWithCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { googleLoginCallbackOf } from '../../request.js';
import { completeGoogleLogin } from './pipeline.js';

/**
 * EXTENSION (google-login) — Google login callback (login_uri) - POST
 *
 * completeGoogleLogin() (pipeline.ts) verifies the posted ID token and
 * establishes the OP session exactly like a password login; this handler only
 * continues to the consent step or shows the error page.
 */
export const loginGoogleRoute = { path: '/login/google', handlers: { POST: signInWithGoogle } } satisfies ScreenRoute;

/** Google が送った ID トークンでログインし、次の画面で応答する（`POST /login/google`）。 */
async function signInWithGoogle({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  const outcome = await completeGoogleLogin(deps, await googleLoginCallbackOf(request));
  if (outcome.kind === 'not_configured') {
    return renderErrorPage(views, {
      error: 'not_found',
      errorDescription: 'Google login is not configured',
      statusCode: 404,
    });
  }
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  return redirectWithCookies(consentScreenUrl(deps.config, outcome.transactionId), outcome.cookies);
}
