import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import { endSessionFormRequestOf, endSessionQueryRequestOf, logoutApprovalOf } from '../../request';
import { respond } from './screens';
import { approveLogout } from './steps/approve-logout';
import { processEndSessionRequest } from './steps/process-end-session-request';

export const logoutRoute = { path: '/logout', handlers: { GET: endSessionByQuery, POST: endSessionByForm } } satisfies ProviderRoute;
export const logoutApproveRoute = { path: '/logout/approve', handlers: { POST: approve } } satisfies ProviderRoute;

async function endSessionByQuery({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [process-end-session-request] id_token_hint を検証し、確認の要否を決める — RP-Initiated Logout 1.0 §2 / §3 / §4
  const outcome = await processEndSessionRequest(deps, endSessionQueryRequestOf(request));

  return respond(outcome);
}

async function endSessionByForm({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [process-end-session-request] id_token_hint を検証し、確認の要否を決める — RP-Initiated Logout 1.0 §2 / §3 / §4
  const outcome = await processEndSessionRequest(deps, await endSessionFormRequestOf(request));

  return respond(outcome);
}

async function approve({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [approve-logout] 確認済み: セッションを終える — RP-Initiated Logout 1.0 §2
  const outcome = await approveLogout(deps, await logoutApprovalOf(request));

  return respond(outcome);
}
