import type { ProviderRequest } from '../../http.js';
import type { OriginCheckInput } from './endpoints/check-session/steps/check-message-origin.js';

export function originCheckInputOf(request: ProviderRequest): OriginCheckInput {
  const query = new URLSearchParams(request.query);
  return { clientId: query.get('client_id'), origin: query.get('origin') };
}
