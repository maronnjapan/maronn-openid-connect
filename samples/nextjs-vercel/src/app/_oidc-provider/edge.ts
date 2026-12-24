import type { ProviderRequest } from './http';
import type { CustomSessionRequestInput } from './session';

export interface ProviderEdge {
  customSessionRequestInputOf: (request: ProviderRequest) => CustomSessionRequestInput;
}
