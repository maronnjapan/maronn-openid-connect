/**
 * EXPERIMENTAL — the dependency the par feature adds for its own steps (the
 * context of feature.ts).
 */
import type { PushedAuthorizationRequestStore } from '@maronn-openid-connect/experimental/par';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** The pushed authorization requests (store.ts). */
    parStore: PushedAuthorizationRequestStore;
  }
}
