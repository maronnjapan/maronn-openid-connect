import { formFieldOf, formOf, type ProviderRequest } from '../../http';
import type { EndSessionRequestInput, LogoutApprovalInput } from './endpoints/logout/outcome';

export function endSessionQueryRequestOf(request: ProviderRequest): EndSessionRequestInput {
  return {
    cookie: request.headers.cookie ?? null,
    parameters: Array.from(new URLSearchParams(request.query), ([name, value]) => ({ name, value })),
  };
}

export async function endSessionFormRequestOf(request: ProviderRequest): Promise<EndSessionRequestInput> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    parameters: Array.from(new Map(form), ([name, value]) => ({ name, value })),
  };
}

export async function logoutApprovalOf(request: ProviderRequest): Promise<LogoutApprovalInput> {
  const form = await formOf(request);
  return {
    cookie: request.headers.cookie ?? null,
    csrfToken: formFieldOf(form, 'csrf_token'),
  };
}
