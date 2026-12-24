import type { ReactNode } from 'react';
import { ClientSummary, clientDisplayName } from '../../client-summary';
import { buildTransactionPath } from '../../core';
import { respondToClient } from '../../pages/authorization-response';
import { redirectToErrorPage } from '../../pages/error-redirect';
import { pageUrl, redirectFromPage, type PageInput, type PageRedirect, type ProviderPage } from '../../pages/react-page';
import { redirectWithCookies } from '../../pages/respond';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../handler';
import { prepareConsent, submitConsent } from './pipeline';
import { consentRequestOf, consentSubmissionOf } from './request';

export const consentPage = { path: '/consent', render: renderConsentPage } satisfies ProviderPage;
export const consentAnswerRoute = { path: '/consent/answer', handlers: { GET: answerConsentPage } } satisfies ProviderRoute;
export const consentDecisionRoute = { path: '/consent/decision', handlers: { POST: submitConsentDecision } } satisfies ProviderRoute;

async function renderConsentPage({ request, deps }: PageInput): Promise<ReactNode | PageRedirect | undefined> {
  const screen = await prepareConsent(deps, consentRequestOf(request));
  if (screen.kind === 'error') return undefined;
  if (screen.kind === 'response') return redirectFromPage(deps.config.issuer, '/consent/answer', request);

  return (
    <main>
      <h1>Authorize Application</h1>
      <ClientSummary client={screen.client}>
        Client <strong>{clientDisplayName(screen.client)}</strong> is requesting access to the following
        scopes:
      </ClientSummary>
      <ul>
        {screen.scopes.map((scope) => (
          <li key={scope}>{scope}</li>
        ))}
      </ul>
      <form method="post" action={buildTransactionPath('/consent/decision', screen.transactionId)}>
        <input type="hidden" name="transaction_id" value={screen.transactionId} />
        <input type="hidden" name="csrf_token" value={screen.csrfToken} />
        <button type="submit" name="action" value="approve">
          Approve
        </button>
        <button type="submit" name="action" value="deny">
          Deny
        </button>
      </form>
    </main>
  );
}

async function answerConsentPage({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const screen = await prepareConsent(deps, consentRequestOf(request));
  if (screen.kind === 'response') return toResponse(screen.response);
  return redirectWithCookies(pageUrl(deps.config.issuer, '/consent', request), [], 303);
}

async function submitConsentDecision({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const submission = await consentSubmissionOf(request);
  const outcome = await submitConsent(deps, submission);

  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'invalid_decision') {
    // [^nextjs.consent.pages.1]
    return redirectToErrorPage(
      issuer,
      'invalid_request',
      'Invalid consent decision. Please use the Approve or Deny button.',
    );
  }
  if (outcome.kind === 'session_missing') {
    // [^nextjs.consent.pages.2]
    return redirectWithCookies(
      new URL(buildTransactionPath('/login', submission.transactionId), issuer).toString(),
      [],
      303,
    );
  }
  // [^nextjs.consent.pages.3]
  return respondToClient(outcome.response, outcome.cookies);
}
