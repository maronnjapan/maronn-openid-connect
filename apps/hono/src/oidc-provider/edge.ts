import type { ProviderRequest } from './http.js';
import type { CustomSessionRequestInput } from './session.js';
import type { Awaitable, ProviderStores } from './store.js';

export interface ProviderEdge {
  customSessionRequestInputOf: (request: ProviderRequest) => CustomSessionRequestInput;
}

export type SessionRequestInputOption = keyof CustomSessionRequestInput extends never
  ? unknown
  : { customSessionRequestInputOf: ProviderEdge['customSessionRequestInputOf'] };

export type ProviderStoresFactory = (request: ProviderRequest) => Awaitable<ProviderStores>;
