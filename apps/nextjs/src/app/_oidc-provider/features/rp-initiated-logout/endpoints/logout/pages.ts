import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import { endSessionFormRequestOf, endSessionQueryRequestOf, logoutApprovalOf } from '../../request';
import { respond } from './screens';
import { approveLogout } from './steps/approve-logout';
import { processEndSessionRequest } from './steps/process-end-session-request';

export const logoutRoute = { path: '/logout', handlers: { GET: endSessionByQuery, POST: endSessionByForm } } satisfies ProviderRoute;
export const logoutApproveRoute = { path: '/logout/approve', handlers: { POST: approve } } satisfies ProviderRoute;

async function endSessionByQuery({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const outcome = await processEndSessionRequest(deps, endSessionQueryRequestOf(request));

  return respond(outcome);
}

async function endSessionByForm({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const outcome = await processEndSessionRequest(deps, await endSessionFormRequestOf(request));

  return respond(outcome);
}

async function approve({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const outcome = await approveLogout(deps, await logoutApprovalOf(request));

  return respond(outcome);
}
