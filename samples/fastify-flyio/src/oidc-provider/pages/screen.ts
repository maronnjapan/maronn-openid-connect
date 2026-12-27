import type { EndpointInput, ProviderRoute } from '../endpoints/handler.js';
import type { LoginMethodView } from '../endpoints/login/login-method-view.js';
import type { Views } from '../views.js';

export interface ScreenInput extends EndpointInput {
  views: Views;
  loginMethodViews: readonly LoginMethodView[];
}

export type ScreenRoute = ProviderRoute<ScreenInput>;
