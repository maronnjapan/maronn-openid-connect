/**
 * The dependencies the device-authorization-grant feature adds to the
 * provider's steps (its context hook in feature.ts puts them in).
 */
import type { DeviceAuthorizationStore } from '@maronn-openid-connect/experimental/device-authorization-grant';

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** EXPERIMENTAL (RFC 8628): the device authorizations, by device_code and user_code. */
    deviceAuthorizationStore: DeviceAuthorizationStore;
  }
}
