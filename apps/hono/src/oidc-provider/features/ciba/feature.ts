import { CIBA_GRANT_TYPE } from './request-store.js';
import { defineFeature } from '../feature.js';
import './config.js';
import './dependencies.js';
import { backchannelAuthenticationRoute } from './endpoints/backchannel-authentication/pipeline.js';
import { cibaApproveRoute, cibaRoute } from './endpoints/ciba/page.js';
import { cibaAuthenticationRequestStore } from './store.js';

export const ciba = defineFeature({
  id: 'ciba',
  routes: [backchannelAuthenticationRoute, cibaRoute, cibaApproveRoute],
  discovery: (issuer) => ({
    backchannel_token_delivery_modes_supported: ['poll'],
    backchannel_authentication_endpoint: `${issuer}/backchannel_authentication`,
  }),
  context: ({ deps, options }) => ({
    cibaAuthenticationRequestStore,
    cibaUserResolver:
      options.cibaUserResolver ??
      (async (loginHint: string) => {
        const claims = await deps.userStore.getClaims(loginHint);
        return claims ? { subject: claims.sub } : null;
      }),
  }),
  token: { grants: [CIBA_GRANT_TYPE] },
});
