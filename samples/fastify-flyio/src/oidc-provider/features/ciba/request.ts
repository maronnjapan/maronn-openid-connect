import type { ProviderEdge } from '../../edge.js';
import { formFieldOf, formOf, sessionRequestInputOf, type ProviderRequest } from '../../http.js';
import type { BackchannelAuthenticationRequestInput } from './endpoints/backchannel-authentication/steps/parse-request.js';
import type { CibaDecisionSubmission, CibaDeviceRequestInput } from './endpoints/ciba/outcome.js';

export async function backchannelAuthenticationRequestOf(request: ProviderRequest): Promise<BackchannelAuthenticationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}

export function cibaDeviceRequestOf(request: ProviderRequest, edge: ProviderEdge): CibaDeviceRequestInput {
  return { request: sessionRequestInputOf(request, edge) };
}

export async function cibaDecisionSubmissionOf(
  request: ProviderRequest,
  edge: ProviderEdge,
): Promise<CibaDecisionSubmission> {
  const form = await formOf(request);
  return {
    ...cibaDeviceRequestOf(request, edge),
    authReqId: formFieldOf(form, 'auth_req_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    decision: formFieldOf(form, 'decision'),
  };
}
