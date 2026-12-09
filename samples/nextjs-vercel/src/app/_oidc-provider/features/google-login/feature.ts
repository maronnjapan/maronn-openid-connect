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

/**
 * 環境変数から「Google でログイン」の設定を読んで返す。
 *
 * クライアント ID は `GOOGLE_CLIENT_ID` から読み、`GOOGLE_CLIENT_ID` がなければ `undefined` を返す。
 * `GOOGLE_HOSTED_DOMAIN` があれば `hostedDomain` に入れ、そのドメインの組織のアカウントだけを受け入れるようにする。
 */
export function readGoogleLoginConfig(): GoogleLoginConfig | undefined {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return undefined;
  const hostedDomain = process.env.GOOGLE_HOSTED_DOMAIN;
  return hostedDomain ? { clientId, hostedDomain } : { clientId };
}

/**
 * EXTENSION (google-login) — Sign in with Google (Google Identity Services,
 * redirect mode) as a login method: the button on the login page (its values
 * and its view) and its callback, POST /login/google
 * (app/(google-login)/login/google/route.ts). It stays off until
 * config.googleLogin (the Google OAuth client ID) is set. See
 * @maronn-openid-connect/google-login.
 */
export const googleLogin = defineFeature({
  id: 'google-login',
  // Set GOOGLE_CLIENT_ID (the OAuth client ID from the Google Cloud console) to
  // render the "Sign in with Google" button, and register <issuer>/login/google
  // as an authorized redirect URI there. GOOGLE_HOSTED_DOMAIN optionally
  // restricts sign-in to one Workspace domain.
  config: { googleLogin: readGoogleLoginConfig() },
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
  loginMethodViews: [googleLoginMethodView],
});
