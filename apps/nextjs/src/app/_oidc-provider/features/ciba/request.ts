import type { ProviderEdge } from '../../edge';
import { formFieldOf, formOf, sessionRequestInputOf, type ProviderRequest } from '../../http';
import type { BackchannelAuthenticationRequestInput } from './endpoints/backchannel-authentication/steps/parse-request';
import type {
  CibaDecisionSubmission,
  CibaDeviceRequestInput,
  CibaLoginSubmission,
} from './endpoints/ciba/outcome';

export async function backchannelAuthenticationRequestOf(request: ProviderRequest): Promise<BackchannelAuthenticationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}

export function cibaDeviceRequestOf(request: ProviderRequest, edge: ProviderEdge): CibaDeviceRequestInput {
  return { cookie: request.headers.cookie ?? null, request: sessionRequestInputOf(request, edge) };
}

export async function cibaLoginSubmissionOf(
  request: ProviderRequest,
  edge: ProviderEdge,
): Promise<CibaLoginSubmission> {
  const form = await formOf(request);
  return {
    ...cibaDeviceRequestOf(request, edge),
    loginTransactionId: formFieldOf(form, 'login_transaction_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    username: formFieldOf(form, 'username'),
    password: formFieldOf(form, 'password'),
  };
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
