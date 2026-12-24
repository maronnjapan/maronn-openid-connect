import type { ProviderConfig } from '../../config.js';
import { buildTransactionPath } from '../../core/index.js';
import type { ProviderResponse } from '../../http.js';
import { respondToClient } from '../../pages/authorization-response.js';
import { renderAuthorizationErrorPage } from '../../pages/errors.js';
import { redirectWithCookies } from '../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../pages/screen.js';
import { toResponse } from '../handler.js';
import type { AuthorizationOutcome } from './outcome.js';
import { processAuthorizationRequest } from './pipeline.js';

export const authorizeRoute = {
  path: '/authorize',
  handlers: { GET: handleAuthorizationRequest, POST: handleAuthorizationRequest },
} satisfies ScreenRoute;

function screenUrl(config: ProviderConfig, path: '/login' | '/consent', transactionId: string): string {
  return new URL(buildTransactionPath(path, transactionId), config.issuer).toString();
}

async function respond({ request, deps, views }: ScreenInput, outcome: AuthorizationOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'bad_request') {
    // [^authorize.page.1]
    return toResponse({ status: 400, body: { error: outcome.error, error_description: outcome.errorDescription } });
  }
  if (outcome.kind === 'authorization_response') {
    // [^authorize.page.2]
    return respondToClient(views, outcome.response, outcome.cookies);
  }
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'login') {
    return redirectWithCookies(screenUrl(deps.config, '/login', outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'consent') {
    return redirectWithCookies(screenUrl(deps.config, '/consent', outcome.transactionId), outcome.cookies);
  }
  if (outcome.kind === 'error') {
    // [^authorize.page.3]
    const acceptsJson = (request.headers.accept ?? '').includes('application/json');
    if (acceptsJson) {
      return toResponse({ status: 400, body: { error: outcome.error, error_description: outcome.errorDescription } });
    }
    return renderAuthorizationErrorPage(views, outcome);
  }
  return toResponse({ status: 500, body: { error: 'server_error' } });
}

async function handleAuthorizationRequest(input: ScreenInput): Promise<ProviderResponse> {
  return respond(input, await processAuthorizationRequest(input.deps, input.request, input.edge));
}
