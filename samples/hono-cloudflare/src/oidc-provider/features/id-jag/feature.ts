import { JWT_BEARER_GRANT_TYPE, TOKEN_EXCHANGE_GRANT_TYPE } from '@maronn-openid-connect/experimental/id-jag';
import { defineFeature } from '../feature.js';

export const idJag = defineFeature({
  id: 'id-jag',
  token: { grants: [TOKEN_EXCHANGE_GRANT_TYPE, JWT_BEARER_GRANT_TYPE] },
  discovery: () => ({
    identity_chaining_requested_token_types_supported: ['urn:ietf:params:oauth:token-type:id-jag'],
    authorization_grant_profiles_supported: ['urn:ietf:params:oauth:grant-profile:id-jag'],
  }),
});
