/**
 * EXPERIMENTAL — the dependency the device-authorization-grant feature adds
 * for its own steps (the context of feature.ts).
 */
import type { DeviceAuthorizationStore } from '@maronn-openid-connect/experimental/device-authorization-grant';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** The device authorization requests (store.ts). */
    deviceAuthorizationStore: DeviceAuthorizationStore;
  }
}
