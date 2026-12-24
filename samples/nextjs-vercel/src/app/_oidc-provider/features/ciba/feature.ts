import { CIBA_GRANT_TYPE } from './request-store';
import { defineFeature } from '../feature';
import './config';
import './dependencies';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from './store';

/**
 * OpenID Connect Client-Initiated Backchannel Authentication
 * (CIBA Core 1.0), poll mode: POST /backchannel_authentication, the
 * authentication device screens under /ciba, and the dispatch-ciba block of
 * endpoints/token/pipeline.ts, which answers the urn:openid:params:grant-type:ciba
 * grant. Settings are in config.ts.
 */
export const ciba = defineFeature({
  id: 'ciba',
  // CIBA Core 1.0 §4 metadata. Only the poll delivery mode is implemented.
  discovery: (issuer) => ({
    backchannel_token_delivery_modes_supported: ['poll'],
    backchannel_authentication_endpoint: `${issuer}/backchannel_authentication`,
  }),
  context: ({ deps, options }) => ({
    cibaAuthenticationRequestStore,
    cibaLoginTransactionStore,
    // CIBA Core 1.0 §7.1: login_hint → subject. The default treats the hint as
    // a username of the user store; pass cibaUserResolver to replace it.
    cibaUserResolver:
      options.cibaUserResolver ??
      (async (loginHint: string) => {
        const claims = await deps.userStore.getClaims(loginHint);
        return claims ? { subject: claims.sub } : null;
      }),
  }),
  token: { grants: [CIBA_GRANT_TYPE] },
});
