import {
  getDefaultGoogleIdTokenVerifier,
  type GoogleIdTokenPayload,
} from '@maronn-openid-connect/google-login';
import { defineFeature } from '../feature';
import type { GoogleLoginConfig } from './config';
import './dependencies';
import { googleLoginMethod } from './login-method';
import { createGoogleLoginNonceStore, googleAccountToFederatedIdentity } from './store';
import { googleLoginMethodView } from './views';

export function readGoogleLoginConfig(): GoogleLoginConfig | undefined {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return undefined;
  const hostedDomain = process.env.GOOGLE_HOSTED_DOMAIN;
  return hostedDomain ? { clientId, hostedDomain } : { clientId };
}

export const googleLogin = defineFeature({
  id: 'google-login',
  config: { googleLogin: readGoogleLoginConfig() },
  context: ({ deps, options, stores }) => ({
    googleLoginNonceStore: createGoogleLoginNonceStore(stores.upstreamLoginStore),
    googleIdTokenVerifier: options.googleIdTokenVerifier ?? getDefaultGoogleIdTokenVerifier(),
    googleAccountResolver: options.googleAccountResolver ?? {
      resolveSubject: async (account: GoogleIdTokenPayload) =>
        (await deps.userStore.linkFederatedIdentity(googleAccountToFederatedIdentity(account))).sub,
    },
  }),
  loginMethods: [googleLoginMethod],
  loginMethodViews: [googleLoginMethodView],
});
