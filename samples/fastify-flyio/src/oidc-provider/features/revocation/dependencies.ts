/**
 * The dependencies the revocation feature adds to the provider's steps (its
 * context hook in feature.ts puts them in).
 */
import type { RevocationTokenResolvers } from '@maronn-openid-connect/core';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** What the revocation endpoint finds and revokes a presented token with (RFC 7009). */
    revocationResolvers: RevocationTokenResolvers;
  }
}
