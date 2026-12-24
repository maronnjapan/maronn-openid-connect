import { defineFeature } from '../feature.js';
import { overwriteBrowserState, sessionStateResponseOf } from './browser-state.js';
import { checkSessionOriginRoute, checkSessionRoute } from './endpoints/check-session/page.js';

export const sessionManagement = defineFeature({
  id: 'session-management',
  routes: [checkSessionRoute, checkSessionOriginRoute],
  discovery: (issuer) => ({ check_session_iframe: `${issuer}/session/check` }),
  session: {
    authorizationResponse: sessionStateResponseOf,
    ended: overwriteBrowserState,
  },
});
