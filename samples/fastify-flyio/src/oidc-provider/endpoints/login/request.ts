import type { ProviderEdge } from '../../edge.js';
import { formFieldOf, formOf, sessionRequestInputOf, type ProviderRequest } from '../../http.js';
import type { LoginRequestInput, LoginSubmission } from './screen.js';

export function loginRequestOf(request: ProviderRequest, edge: ProviderEdge): LoginRequestInput {
  return {
    cookie: request.headers.cookie ?? null,
    urlTransactionIds: new URLSearchParams(request.query).getAll('transaction_id'),
    request: sessionRequestInputOf(request, edge),
  };
}

export async function loginSubmissionOf(request: ProviderRequest, edge: ProviderEdge): Promise<LoginSubmission> {
  const form = await formOf(request);
  return {
    ...loginRequestOf(request, edge),
    origin: request.headers.origin ?? null,
    secFetchSite: request.headers['sec-fetch-site'] ?? null,
    transactionId: formFieldOf(form, 'transaction_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    loginMethod: formFieldOf(form, 'login_method'),
    form: Object.fromEntries(form),
  };
}
