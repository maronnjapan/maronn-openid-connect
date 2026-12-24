import { CIBA_GRANT_TYPE } from './request-store';
import { defineFeature } from '../feature';
import './config';
import './dependencies';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from './store';

export const ciba = defineFeature({
  id: 'ciba',
  discovery: (issuer) => ({
    backchannel_token_delivery_modes_supported: ['poll'],
    backchannel_authentication_endpoint: `${issuer}/backchannel_authentication`,
  }),
  context: ({ deps, options }) => ({
    cibaAuthenticationRequestStore,
    cibaLoginTransactionStore,
    cibaUserResolver:
      options.cibaUserResolver ??
      (async (loginHint: string) => {
        const claims = await deps.userStore.getClaims(loginHint);
        return claims ? { subject: claims.sub } : null;
      }),
  }),
  token: { grants: [CIBA_GRANT_TYPE] },
});
