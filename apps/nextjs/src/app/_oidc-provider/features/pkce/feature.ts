import { defineFeature } from '../feature';

export const pkce = defineFeature({
  id: 'pkce',
  config: {
    allowNonPkceAuthorizationCodeFlow: process.env.OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW === '1',
  },
});
