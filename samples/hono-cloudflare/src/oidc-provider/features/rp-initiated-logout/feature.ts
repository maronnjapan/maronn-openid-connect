import { defineFeature } from '../feature.js';
import './config.js';
import { logoutApproveRoute, logoutRoute } from './endpoints/logout/page.js';

export const rpInitiatedLogout = defineFeature({
  id: 'rp-initiated-logout',
  routes: [logoutRoute, logoutApproveRoute],
  discovery: (issuer) => ({ end_session_endpoint: `${issuer}/logout` }),
});
