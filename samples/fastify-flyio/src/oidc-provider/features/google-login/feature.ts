import {
  getDefaultGoogleIdTokenVerifier,
  type GoogleIdTokenPayload,
} from '@maronn-openid-connect/google-login';
import { defineFeature } from '../feature.js';
import './config.js';
import './dependencies.js';
import { loginGoogleRoute } from './endpoints/login-google/page.js';
import { googleLoginMethod } from './login-method.js';
import { createGoogleLoginNonceStore, googleAccountToFederatedIdentity } from './store.js';
import { googleLoginMethodView } from './views.js';

export const googleLogin = defineFeature({
  id: 'google-login',
  routes: [loginGoogleRoute],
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
