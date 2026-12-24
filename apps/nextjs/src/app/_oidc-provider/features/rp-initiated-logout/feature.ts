import { defineFeature } from '../feature';
import './config';

export const rpInitiatedLogout = defineFeature({
  id: 'rp-initiated-logout',
  discovery: (issuer) => ({ end_session_endpoint: `${issuer}/logout` }),
});
