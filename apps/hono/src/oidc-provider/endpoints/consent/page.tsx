/** @jsxImportSource hono/jsx */
import type { ProviderResponse } from '../../http.js';
import { respondToClient } from '../../pages/authorization-response.js';
import { renderErrorPage } from '../../pages/errors.js';
import type { ScreenInput, ScreenRoute } from '../../pages/screen.js';
import { renderView, type ConsentPageParams, type Views } from '../../views.js';
import { toResponse } from '../handler.js';
import { prepareConsent, submitConsent } from './pipeline.js';
import { consentRequestOf, consentSubmissionOf } from './request.js';

export const consentRoute = {
  path: '/consent',
  handlers: { GET: showConsent, POST: decideConsent },
} satisfies ScreenRoute;

export function renderConsentPage(views: Views, params: ConsentPageParams): Promise<ProviderResponse> {
  return renderView(<views.consentPage {...params} />);
}

async function showConsent({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  const screen = await prepareConsent(deps, consentRequestOf(request));
  if (screen.kind === 'error') return renderErrorPage(views, screen);
  if (screen.kind === 'response') return toResponse(screen.response);
  return renderConsentPage(views, {
    transactionId: screen.transactionId,
    csrfToken: screen.csrfToken,
    scopes: screen.scopes,
    client: screen.client,
  });
}

async function decideConsent({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  const outcome = await submitConsent(deps, await consentSubmissionOf(request));

  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'invalid_decision') {
    // [^consent.page.1]
    return renderErrorPage(views, {
      error: 'Invalid consent decision. Please use the Approve or Deny button.',
      statusCode: 400,
    });
  }
  if (outcome.kind === 'session_missing') {
    return renderErrorPage(views, {
      error: 'Authentication session not found. Please restart login.',
      statusCode: 400,
    });
  }
  // [^consent.page.2]
  return respondToClient(views, outcome.response, outcome.cookies);
}
