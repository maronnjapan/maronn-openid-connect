export {};

declare module '../../config' {
  interface RegisteredClient {
    tlsClientCertificateBoundAccessTokens?: boolean;
    tlsClientAuthSanDns?: string;
    tlsClientAuthSanUri?: string;
    tlsClientAuthSanIp?: string;
    tlsClientAuthSanEmail?: string;
  }
}
