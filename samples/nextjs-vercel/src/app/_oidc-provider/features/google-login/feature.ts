import { getDefaultGoogleIdTokenVerifier, type GoogleIdTokenPayload } from '@maronn-openid-connect/google-login';
import { defineFeature } from '../feature';
import type { GoogleLoginConfig } from './config';
import './dependencies';
import { googleLoginMethod } from './login-method';
import { createGoogleLoginNonceStore, googleAccountToFederatedIdentity } from './store';

/**
 * Sign in with Google as a login method: the button on the login page
 * (login-method.tsx) and the callback app/(google-login)/login/google/route.ts.
 */
export const googleLogin = defineFeature({
  id: 'google-login',
  // Set GOOGLE_CLIENT_ID (the OAuth client ID from the Google Cloud console) to
  // render the "Sign in with Google" button, and register <issuer>/login/google
  // as an authorized redirect URI there. GOOGLE_HOSTED_DOMAIN optionally
  // restricts sign-in to one Workspace domain.
  config: { googleLogin: readGoogleLoginConfig() },
  context: ({ deps }) => ({
    // The nonces of the sign-ins at Google in progress, among the upstream
    // logins of the stores: the login page issues them, the callback uses them up.
    googleLoginNonceStore: createGoogleLoginNonceStore(deps.stores.upstreamLoginStore),
    // Verifies the ID token Google posts: google-auth-library
    // (OAuth2Client.verifyIdToken) with a process-wide certificate cache.
    // Replace it for tests or a proxied environment.
    googleIdTokenVerifier: getDefaultGoogleIdTokenVerifier(),
    // Maps a verified Google account to the OP subject: just-in-time
    // provisioning through the user store (userStore.linkFederatedIdentity),
    // keyed by the Google sub.
    googleAccountResolver: {
      resolveSubject: async (account: GoogleIdTokenPayload) =>
        (await deps.userStore.linkFederatedIdentity(googleAccountToFederatedIdentity(account))).sub,
    },
  }),
  loginMethods: [googleLoginMethod],
});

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
