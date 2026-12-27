import type { ProviderEdge } from '../../edge.js';
import { formFieldOf, formOf, sessionRequestInputOf, type ProviderRequest } from '../../http.js';
import type { DeviceAuthorizationRequestInput } from './endpoints/device-authorization/steps/parse-request.js';
import type {
  DeviceApprovalRequest,
  DeviceDecisionSubmission,
  DeviceUserCodeSubmission,
} from './endpoints/device/outcome.js';

export async function deviceAuthorizationRequestOf(request: ProviderRequest): Promise<DeviceAuthorizationRequestInput> {
  return {
    contentType: request.headers['content-type'] ?? null,
    authorization: request.headers.authorization ?? null,
    body: await request.readBody().catch(() => null),
  };
}

export function deviceUserCodeQueryOf(request: ProviderRequest): string {
  return new URLSearchParams(request.query).get('user_code') ?? '';
}

export async function deviceUserCodeSubmissionOf(request: ProviderRequest): Promise<DeviceUserCodeSubmission> {
  const form = await formOf(request);
  return {
    origin: request.headers.origin ?? null,
    secFetchSite: request.headers['sec-fetch-site'] ?? null,
    userCode: formFieldOf(form, 'user_code'),
  };
}

export function deviceApprovalRequestOf(request: ProviderRequest, edge: ProviderEdge): DeviceApprovalRequest {
  return {
    cookie: request.headers.cookie ?? null,
    request: sessionRequestInputOf(request, edge),
    userCode: deviceUserCodeQueryOf(request),
  };
}

export async function deviceDecisionSubmissionOf(
  request: ProviderRequest,
  edge: ProviderEdge,
): Promise<DeviceDecisionSubmission> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    request: sessionRequestInputOf(request, edge),
    userCode: formFieldOf(form, 'user_code'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    decision: formFieldOf(form, 'decision'),
  };
}
