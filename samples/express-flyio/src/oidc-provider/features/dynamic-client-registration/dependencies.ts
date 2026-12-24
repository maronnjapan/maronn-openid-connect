import type { DynamicClientRegistrationConfig } from './config.js';
import type { DynamicallyRegisteredClientStore } from './store.js';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    dynamicClientStore: DynamicallyRegisteredClientStore;
    dynamicClientRegistrationConfig: DynamicClientRegistrationConfig;
  }
}
