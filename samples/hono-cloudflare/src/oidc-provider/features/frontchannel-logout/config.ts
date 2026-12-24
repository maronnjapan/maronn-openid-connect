export {};

declare module '../../config.js' {
  interface RegisteredClient {
    frontchannelLogoutUri?: string;
    frontchannelLogoutSessionRequired?: boolean;
  }
}
