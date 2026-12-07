import {
  getDefaultGoogleIdTokenVerifier,
  type GoogleAccountResolver,
  type GoogleIdTokenPayload,
  type GoogleIdTokenVerifier,
} from '@maronn-openid-connect/google-login';
import { defineFeature } from '../feature.js';
import './config.js';
import './dependencies.js';
import { loginGooglePage } from './endpoints/login-google/page.js';
import { googleLoginMethod } from './login-method.js';
import { createGoogleLoginNonceStore, googleAccountToFederatedIdentity } from './store.js';

/**
 * EXTENSION (google-login) — Sign in with Google (Google Identity Services,
 * redirect mode) as a login method: the button on the login page and its
 * callback, POST /login/google. It stays off until config.googleLogin (the
 * Google OAuth client ID) is set. See @maronn-openid-connect/google-login.
 */
export const googleLogin = defineFeature({
  id: 'google-login',
  routes: [{ path: '/login/google', app: loginGooglePage, methods: ['POST'] }],
  // The googleIdTokenVerifier and googleAccountResolver options are declared
  // at the end of this file.
  context: ({ deps, options, stores }) => ({
    googleLoginNonceStore: createGoogleLoginNonceStore(stores.upstreamLoginStore),
    googleIdTokenVerifier: options.googleIdTokenVerifier ?? getDefaultGoogleIdTokenVerifier(),
    // Just-in-time provisioning through the user store, keyed by the Google sub.
    googleAccountResolver: options.googleAccountResolver ?? {
      resolveSubject: async (account: GoogleIdTokenPayload) =>
        (await deps.userStore.linkFederatedIdentity(googleAccountToFederatedIdentity(account))).sub,
    },
  }),
  loginMethods: [googleLoginMethod],
});

declare module '../../app.js' {
  interface OidcProviderOptions {
    /**
     * EXTENSION (google-login): verifier for the ID token Google posts to
     * /login/google. Defaults to google-auth-library (OAuth2Client.verifyIdToken)
     * with a process-wide certificate cache; inject a custom one for tests or a
     * proxied environment.
     */
    googleIdTokenVerifier?: GoogleIdTokenVerifier;
    /**
     * EXTENSION (google-login): map a verified Google account to the OP subject.
     * Defaults to just-in-time provisioning through the user store
     * (userStore.linkFederatedIdentity), keyed by the Google `sub`.
     */
    googleAccountResolver?: GoogleAccountResolver;
  }
}
