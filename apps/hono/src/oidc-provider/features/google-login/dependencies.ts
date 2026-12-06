/**
 * The dependencies the google-login feature adds to the provider's steps
 * (its context hook in feature.ts puts them in).
 */
import type {
  GoogleAccountResolver,
  GoogleIdTokenVerifier,
  GoogleLoginNonceStore,
} from '@maronn-openid-connect/google-login';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** EXTENSION (google-login): the nonces of the sign-ins at Google in progress, on the upstream login store. */
    googleLoginNonceStore: GoogleLoginNonceStore;
    /** EXTENSION (google-login): verifies the ID token Google posts to /login/google. */
    googleIdTokenVerifier: GoogleIdTokenVerifier;
    /** EXTENSION (google-login): the OP subject of a verified Google account. */
    googleAccountResolver: GoogleAccountResolver;
  }
}
