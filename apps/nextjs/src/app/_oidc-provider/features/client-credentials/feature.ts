import { CLIENT_CREDENTIALS_GRANT_TYPE } from '../../core';
import { defineFeature } from '../feature';
import './config';

export const clientCredentials = defineFeature({
  id: 'client-credentials',
  config: {
    clientCredentialsAllowedAudiences: process.env.OIDC_CLIENT_CREDENTIALS_ALLOWED_AUDIENCES?.match(/[^\s,]+/g) ?? [],
  },
  token: { grants: [CLIENT_CREDENTIALS_GRANT_TYPE] },
});
