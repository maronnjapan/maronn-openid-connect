import type {
  GoogleAccountResolver,
  GoogleIdTokenVerifier,
} from '@maronn-openid-connect/google-login';

export interface GoogleLoginConfig {
  clientId: string;
  hostedDomain?: string | string[];
  requireVerifiedEmail?: boolean;
}

declare module '../../config.js' {
  interface ProviderConfig {
    googleLogin?: GoogleLoginConfig;
  }
}

declare module '../../app.js' {
  interface OidcProviderOptions {
    googleIdTokenVerifier?: GoogleIdTokenVerifier;
    googleAccountResolver?: GoogleAccountResolver;
  }
}
