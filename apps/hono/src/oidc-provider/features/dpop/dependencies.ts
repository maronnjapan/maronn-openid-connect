/**
 * The dependencies the dpop feature adds to the provider's steps (its context
 * hook in feature.ts puts them in).
 */
declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /**
     * EXTENSION (dpop): the secret the DPoP nonces of this OP are signed with
     * (HMAC-SHA256, nonce.ts), at least 32 bytes of UTF-8: the dpopNonceSecret
     * option of createApp() / applyOidc() (app.ts), or in Next.js the
     * environment variable OIDC_DPOP_NONCE_SECRET, which feature.ts reads
     * once, when provider.ts assembles the dependencies. Give every instance
     * of the provider the same secret, so that each accepts the nonces of the
     * others. Undefined makes each instance use a random key of its own
     * (dpopNonceKeyOf() of nonce.ts; each isolate on Workers, each Node.js
     * process of Hono, Express, Fastify or next start, each instance of a
     * serverless function), which the other instances and the instance after
     * a restart do not have: only a single long-lived instance accepts its
     * nonces then.
     */
    dpopNonceSecret: string | undefined;
  }
}

export {};
