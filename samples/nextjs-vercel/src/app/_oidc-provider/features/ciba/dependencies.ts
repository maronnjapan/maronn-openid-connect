import type { CibaAuthenticationRequestStore, CibaLoginTransactionStore } from './request-store';

export type CibaUserResolver = (
  loginHint: string,
) => Promise<{ subject: string } | null> | { subject: string } | null;

declare module '../../dependencies' {
  interface ProviderDependencies {
    cibaAuthenticationRequestStore: CibaAuthenticationRequestStore;
    cibaLoginTransactionStore: CibaLoginTransactionStore;
    cibaUserResolver: CibaUserResolver;
  }
}
