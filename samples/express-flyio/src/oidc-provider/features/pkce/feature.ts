import { defineFeature } from '../feature.js';

export const pkce = defineFeature({
  id: 'pkce',
  config: { allowNonPkceAuthorizationCodeFlow: false },
});
