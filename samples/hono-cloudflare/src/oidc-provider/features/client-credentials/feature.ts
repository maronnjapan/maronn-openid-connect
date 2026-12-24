import { CLIENT_CREDENTIALS_GRANT_TYPE } from '../../core/index.js';
import { defineFeature } from '../feature.js';
import './config.js';

export const clientCredentials = defineFeature({
  id: 'client-credentials',
  config: { clientCredentialsAllowedAudiences: [] },
  token: { grants: [CLIENT_CREDENTIALS_GRANT_TYPE] },
});
