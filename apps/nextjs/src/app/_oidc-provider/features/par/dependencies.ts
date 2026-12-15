/**
 * the dependency the par feature adds for its own steps (the
 * context of feature.ts).
 */
import type { PushedAuthorizationRequestStore } from './store-contract';

declare module '../../dependencies' {
  interface ProviderDependencies {
    /** The pushed authorization requests (store.ts). */
    parStore: PushedAuthorizationRequestStore;
  }
}
