import { defineFeature } from '../feature';
import { overwriteBrowserState, sessionStateResponseOf } from './browser-state';

export const sessionManagement = defineFeature({
  id: 'session-management',
  discovery: (issuer) => ({ check_session_iframe: `${issuer}/session/check` }),
  session: {
    authorizationResponse: sessionStateResponseOf,
    ended: overwriteBrowserState,
  },
});
