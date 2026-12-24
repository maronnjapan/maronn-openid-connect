import { buildTransactionPath } from '../../core';
import { respondToClient } from '../../pages/authorization-response';
import { redirectToErrorPage } from '../../pages/error-redirect';
import { redirectWithCookies } from '../../pages/respond';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../handler';
import type { AuthorizationOutcome } from './outcome';
import { processAuthorizationRequest } from './pipeline';

export const authorizeRoute = {
  path: '/authorize',
  handlers: { GET: handleAuthorizationRequest, POST: handleAuthorizationRequest },
} satisfies ProviderRoute;

function screenUrl(issuer: string, path: '/login' | '/consent', transactionId: string): string {
  return new URL(buildTransactionPath(path, transactionId), issuer).toString();
}

function respond({ request, deps }: EndpointInput, outcome: AuthorizationOutcome): ProviderResponse {
  const issuer = deps.config.issuer;
  if (outcome.kind === 'bad_request') {
    // [^nextjs.authorize.pages.1]
    return toResponse({ status: 400, body: { error: outcome.error, error_description: outcome.errorDescription } });
  }
  if (outcome.kind === 'authorization_response') {
    // [^nextjs.authorize.pages.2]
    return respondToClient(outcome.response, outcome.cookies);
  }
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'login') {
    return redirectWithCookies(screenUrl(issuer, '/login', outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'consent') {
    return redirectWithCookies(screenUrl(issuer, '/consent', outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'error') {
    // [^nextjs.authorize.pages.3]
    if ((request.headers.accept ?? '').includes('application/json')) {
      return toResponse({ status: 400, body: { error: outcome.error, error_description: outcome.errorDescription } });
    }
    return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  }
  return toResponse({ status: 500, body: { error: 'server_error' } });
}

async function handleAuthorizationRequest(input: EndpointInput): Promise<ProviderResponse> {
  return respond(input, await processAuthorizationRequest(input.deps, input.request, input.edge));
}
