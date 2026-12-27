import { buildTransactionPath } from '../../../../core';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../../../../endpoints/handler';
import { redirectToErrorPage } from '../../../../pages/error-redirect';
import { redirectWithCookies } from '../../../../pages/respond';
import { googleLoginCallbackOf } from '../../request';
import { completeGoogleLogin } from './pipeline';

export const loginGoogleRoute = { path: '/login/google', handlers: { POST: signInWithGoogle } } satisfies ProviderRoute;

async function signInWithGoogle({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const outcome = await completeGoogleLogin(deps, await googleLoginCallbackOf(request, edge));
  if (outcome.kind === 'not_configured') return toResponse({ status: 404 });
  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'continue') {
    return redirectWithCookies(new URL(buildTransactionPath('/login', outcome.transactionId), issuer).toString());
  }
  if (outcome.kind === 'returned') return redirectWithCookies(outcome.location, outcome.cookies);
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
  );
}
