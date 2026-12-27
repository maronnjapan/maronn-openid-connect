import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import { cibaDecisionSubmissionOf, cibaDeviceRequestOf } from '../../request';
import { respond } from './screens';
import { prepareCibaDevice } from './steps/prepare-device';
import { submitCibaDecision } from './steps/submit-decision';

export const cibaRoute = { path: '/ciba', handlers: { GET: showCibaDevice } } satisfies ProviderRoute;
export const cibaApproveRoute = { path: '/ciba/approve', handlers: { POST: decideCiba } } satisfies ProviderRoute;

async function showCibaDevice({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [prepare-device] ログインを求め、保留中のリクエストを並べる
  const outcome = await prepareCibaDevice(deps, cibaDeviceRequestOf(request, edge));

  return respond(deps.config, outcome);
}

async function decideCiba({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [submit-decision] 保留中のリクエストを承認または拒否する — CIBA Core 1.0 §7.1 (authentication device)
  const outcome = await submitCibaDecision(deps, await cibaDecisionSubmissionOf(request, edge));

  return respond(deps.config, outcome);
}
