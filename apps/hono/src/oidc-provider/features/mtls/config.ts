export {};

declare module '../../config.js' {
  interface RegisteredClient {
    tlsClientCertificateBoundAccessTokens?: boolean;
    tlsClientAuthSanDns?: string;
    tlsClientAuthSanUri?: string;
    tlsClientAuthSanIp?: string;
    tlsClientAuthSanEmail?: string;
  }
}
