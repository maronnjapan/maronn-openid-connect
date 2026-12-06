/**
 * The dependencies the par feature adds to the provider's steps (its context
 * hook in feature.ts puts them in).
 */
import type { PushedAuthorizationRequestStore } from '@maronn-openid-connect/experimental/par';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** EXPERIMENTAL (RFC 9126): the pushed authorization requests, until their request_uri is used. */
    parStore: PushedAuthorizationRequestStore;
  }
}
