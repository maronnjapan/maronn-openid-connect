import type {
  GoogleAccountResolver,
  GoogleIdTokenVerifier,
  GoogleLoginNonceStore,
} from '@maronn-openid-connect/google-login';

declare module '../../dependencies' {
  interface ProviderDependencies {
    googleLoginNonceStore: GoogleLoginNonceStore;
    googleIdTokenVerifier: GoogleIdTokenVerifier;
    googleAccountResolver: GoogleAccountResolver;
  }
}
