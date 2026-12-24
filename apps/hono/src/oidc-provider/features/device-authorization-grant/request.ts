import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
import type { DeviceAuthorizationRequestInput } from './endpoints/device-authorization/steps/parse-request.js';
import type {
  DeviceDecisionSubmission,
  DeviceLoginSubmission,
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
    cookie: request.headers.cookie ?? null,
    userCode: formFieldOf(form, 'user_code'),
  };
}

export async function deviceLoginSubmissionOf(request: ProviderRequest): Promise<DeviceLoginSubmission> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    userCode: formFieldOf(form, 'user_code'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    username: formFieldOf(form, 'username'),
    password: formFieldOf(form, 'password'),
  };
}

export async function deviceDecisionSubmissionOf(request: ProviderRequest): Promise<DeviceDecisionSubmission> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    userCode: formFieldOf(form, 'user_code'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    decision: formFieldOf(form, 'decision'),
  };
}
