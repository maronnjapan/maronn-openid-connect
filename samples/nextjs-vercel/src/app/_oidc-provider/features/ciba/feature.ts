import { CIBA_GRANT_TYPE } from '@maronn-openid-connect/experimental/ciba';
import { defineFeature } from '../feature';
import { cibaAuthenticationRequestStore, cibaLoginTransactionStore } from './store';
import { resolveCibaUser } from './user';

/**
 * Client-Initiated Backchannel Authentication (CIBA Core 1.0, poll mode):
 * app/(ciba)/ (backchannel_authentication and the authentication device
 * pages), and the (feature: ciba) block of the token endpoint
 * (steps/dispatch-ciba.ts).
 */
export const ciba = defineFeature({
  id: 'ciba',
  // CIBA Core 1.0 §4 metadata. Only the poll delivery mode is implemented.
  discovery: (issuer) => ({
    backchannel_token_delivery_modes_supported: ['poll'],
    backchannel_authentication_endpoint: `${issuer}/backchannel_authentication`,
  }),
  // The stores its steps read and the End-User of a login_hint (dependencies.ts).
  context: ({ deps }) => ({
    cibaAuthenticationRequestStore,
    cibaLoginTransactionStore,
    // CIBA Core 1.0 §7.1: login_hint → subject (resolveCibaUser() of user.ts).
    cibaUserResolver: (loginHint: string) => resolveCibaUser(deps, loginHint),
  }),
  token: { grants: [CIBA_GRANT_TYPE] },
});
