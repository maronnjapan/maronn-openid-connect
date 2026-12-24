import type { DynamicClientRegistrationConfig } from './config';
import type { DynamicallyRegisteredClientStore } from './store';

declare module '../../dependencies' {
  interface ProviderDependencies {
    dynamicClientStore: DynamicallyRegisteredClientStore;
    dynamicClientRegistrationConfig: DynamicClientRegistrationConfig;
  }
}
