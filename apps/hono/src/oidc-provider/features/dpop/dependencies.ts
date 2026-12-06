/**
 * The dependencies the dpop feature adds to the provider's steps (its context
 * hook in feature.ts puts them in).
 */
declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /**
     * EXTENSION (dpop): the secret the DPoP nonces of this OP are signed with
     * (the dpopNonceSecret option of createApp() / applyOidc(); the
     * environment variable OIDC_DPOP_NONCE_SECRET in Next.js). Undefined makes
     * each instance use a random key of its own (server-nonce.ts).
     */
    dpopNonceSecret: string | undefined;
  }
}

export {};
