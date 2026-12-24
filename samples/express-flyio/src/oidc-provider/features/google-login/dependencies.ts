import type {
  GoogleAccountResolver,
  GoogleIdTokenVerifier,
  GoogleLoginNonceStore,
} from '@maronn-openid-connect/google-login';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    googleLoginNonceStore: GoogleLoginNonceStore;
    googleIdTokenVerifier: GoogleIdTokenVerifier;
    googleAccountResolver: GoogleAccountResolver;
  }
}
