import type { EndpointInput, ProviderRoute } from '../endpoints/handler.js';
import type { Views } from '../views.js';

export interface ScreenInput extends EndpointInput {
  views: Views;
}

export type ScreenRoute = ProviderRoute<ScreenInput>;
