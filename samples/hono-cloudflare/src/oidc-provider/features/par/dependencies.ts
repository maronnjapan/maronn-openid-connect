import type { PushedAuthorizationRequestStore } from './store-contract.js';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    parStore: PushedAuthorizationRequestStore;
  }
}
