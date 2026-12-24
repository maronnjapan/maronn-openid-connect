import type { RevocationTokenResolvers } from '../../core/index.js';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    revocationResolvers: RevocationTokenResolvers;
  }
}
