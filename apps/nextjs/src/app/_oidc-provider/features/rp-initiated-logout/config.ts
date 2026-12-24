export {};

declare module '../../config' {
  interface RegisteredClient {
    postLogoutRedirectUris?: string[];
  }
}
