import type { PushedAuthorizationRequestStore } from './store-contract';

declare module '../../dependencies' {
  interface ProviderDependencies {
    parStore: PushedAuthorizationRequestStore;
  }
}
