import type { DeviceAuthorizationStore } from '@maronn-openid-connect/experimental/device-authorization-grant';

declare module '../../dependencies' {
  interface ProviderDependencies {
    deviceAuthorizationStore: DeviceAuthorizationStore;
  }
}
