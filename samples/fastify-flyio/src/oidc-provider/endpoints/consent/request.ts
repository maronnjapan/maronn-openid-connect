import { formFieldOf, formOf, type ProviderRequest } from '../../http.js';
import type { ConsentRequestInput, ConsentSubmission } from './screen.js';

export function consentRequestOf(request: ProviderRequest): ConsentRequestInput {
  return {
    cookie: request.headers.cookie ?? null,
    urlTransactionIds: new URLSearchParams(request.query).getAll('transaction_id'),
  };
}

export async function consentSubmissionOf(request: ProviderRequest): Promise<ConsentSubmission> {
  const form = await formOf(request);
  return {
    ...consentRequestOf(request),
    origin: request.headers.origin ?? null,
    secFetchSite: request.headers['sec-fetch-site'] ?? null,
    transactionId: formFieldOf(form, 'transaction_id'),
    csrfToken: formFieldOf(form, 'csrf_token'),
    action: formFieldOf(form, 'action'),
  };
}
