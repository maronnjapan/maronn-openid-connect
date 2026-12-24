import type { RevocationTokenResolvers } from '../../core';

declare module '../../dependencies' {
  interface ProviderDependencies {
    revocationResolvers: RevocationTokenResolvers;
  }
}
