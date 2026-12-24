export {};

declare module '../../config' {
  interface RegisteredClient {
    frontchannelLogoutUri?: string;
    frontchannelLogoutSessionRequired?: boolean;
  }
}
