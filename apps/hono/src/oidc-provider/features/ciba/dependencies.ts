import type { CibaAuthenticationRequestStore, CibaLoginTransactionStore } from './request-store.js';

export type CibaUserResolver = (
  loginHint: string,
) => Promise<{ subject: string } | null> | { subject: string } | null;

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    cibaAuthenticationRequestStore: CibaAuthenticationRequestStore;
    cibaLoginTransactionStore: CibaLoginTransactionStore;
    cibaUserResolver: CibaUserResolver;
  }
}
