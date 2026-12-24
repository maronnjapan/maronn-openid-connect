import type { ProviderRequest } from '../../http';
import type { OriginCheckInput } from './endpoints/check-session/steps/check-message-origin';

export function originCheckInputOf(request: ProviderRequest): OriginCheckInput {
  const query = new URLSearchParams(request.query);
  return { clientId: query.get('client_id'), origin: query.get('origin') };
}
