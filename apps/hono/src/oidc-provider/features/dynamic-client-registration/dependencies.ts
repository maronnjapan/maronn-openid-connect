/**
 * The dependencies the dynamic-client-registration feature adds to the
 * provider's steps (its context hook in feature.ts puts them in, and wraps
 * the client resolvers of the provider so they also find the clients
 * registered here).
 */
import type { DynamicClientRegistrationConfig } from './config.js';
import type { DynamicallyRegisteredClientStore } from './store.js';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** EXPERIMENTAL (RFC 7591): the clients registered at the registration endpoint. */
    dynamicClientStore: DynamicallyRegisteredClientStore;
    /** EXPERIMENTAL (RFC 7591): the settings of the registration endpoint, with the dynamicClientRegistration option. */
    dynamicClientRegistrationConfig: DynamicClientRegistrationConfig;
  }
}
