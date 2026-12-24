export {};

declare module '../../config.js' {
  interface RegisteredClient {
    postLogoutRedirectUris?: string[];
  }
}
