import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
import type { LoginRequestInput, LoginSubmission } from './screen.js';

export function loginRequestOf(request: ProviderRequest): LoginRequestInput {
  return {
    cookie: request.headers.cookie ?? null,
    urlTransactionIds: new URLSearchParams(request.query).getAll('transaction_id'),
  };
}

export async function loginSubmissionOf(request: ProviderRequest): Promise<LoginSubmission> {
  const form = await formOf(request);
  return {
    ...loginRequestOf(request),
    origin: request.headers.origin ?? null,
    secFetchSite: request.headers['sec-fetch-site'] ?? null,
    transactionId: formFieldOf(form, 'transaction_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    username: formFieldOf(form, 'username'),
    password: formFieldOf(form, 'password'),
  };
}
