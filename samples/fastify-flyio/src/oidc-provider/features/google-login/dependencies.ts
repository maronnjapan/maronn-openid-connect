/**
 * EXTENSION (google-login) — the dependencies the google-login feature adds
 * for its own steps (the context hook of feature.ts returns them).
 */
import type {
  GoogleAccountResolver,
  GoogleIdTokenVerifier,
  GoogleLoginNonceStore,
} from '@maronn-openid-connect/google-login';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** The nonces of the Google sign-ins, on the upstream login store of the request (store.ts). */
    googleLoginNonceStore: GoogleLoginNonceStore;
    /** The `googleIdTokenVerifier` option, or the default verifier (google-auth-library). */
    googleIdTokenVerifier: GoogleIdTokenVerifier;
    /** The `googleAccountResolver` option, or just-in-time provisioning through the user store. */
    googleAccountResolver: GoogleAccountResolver;
  }
}
