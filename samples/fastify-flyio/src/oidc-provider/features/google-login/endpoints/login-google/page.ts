import { toResponse } from '../../../../endpoints/handler.js';
import { consentScreenUrl, loginScreenUrl } from '../../../../endpoints/login/page.js';
import type { ProviderResponse } from '../../../../http.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { redirectWithCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { googleLoginCallbackOf } from '../../request.js';
import { completeGoogleLogin } from './pipeline.js';

export const loginGoogleRoute = { path: '/login/google', handlers: { POST: signInWithGoogle } } satisfies ScreenRoute;

async function signInWithGoogle({ request, deps, edge, views }: ScreenInput): Promise<ProviderResponse> {
  const outcome = await completeGoogleLogin(deps, await googleLoginCallbackOf(request, edge));
  if (outcome.kind === 'not_configured') {
    return renderErrorPage(views, {
      error: 'not_found',
      errorDescription: 'Google login is not configured',
      statusCode: 404,
    });
  }
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'continue') return redirectWithCookies(loginScreenUrl(deps.config, outcome.transactionId));
  if (outcome.kind === 'returned') return redirectWithCookies(outcome.location, outcome.cookies);
  return redirectWithCookies(consentScreenUrl(deps.config, outcome.transactionId), outcome.cookies);
}
