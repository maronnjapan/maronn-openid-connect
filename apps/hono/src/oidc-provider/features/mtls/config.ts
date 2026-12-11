/**
 * EXTENSION (mtls): the client metadata of OAuth 2.0 Mutual-TLS (RFC 8705),
 * added to RegisteredClient (config.ts).
 *
 * The feature has no setting of its own. The aliases of the endpoints for
 * clients of mutual TLS are mtlsEndpointAliases of ProviderConfig
 * (config.ts): the feature publishes them (feature.ts).
 *
 * A client that authenticates with its client certificate registers the
 * method in tokenEndpointAuthMethods of RegisteredClient (config.ts):
 * self_signed_tls_client_auth (RFC 8705 §2.2), with its certificates in the
 * x5c of its keys of the self_signed_tls_client_auth purpose
 * (ClientRegistration.keys, RFC 7517 §4.7) or of the keys of its jwksUri.
 * client-auth.ts compares the certificate of a request with them.
 */
export {};

declare module '../../config.js' {
  interface RegisteredClient {
    /**
     * EXTENSION (mtls): the tls_client_certificate_bound_access_tokens client
     * metadata (RFC 8705 §3.4). true says the client uses certificate-bound
     * access tokens: the token endpoint binds every access token of the
     * client to the client certificate of the token request (cnf x5t#S256)
     * and rejects a token request of the client without a client certificate,
     * or with a DPoP header (invalid_request). Omitted means false: the
     * tokens of the client are not bound to a certificate, even when it
     * presents one. Do not set it together with dpopBoundAccessTokens: such a
     * client gets no token. The memory database keeps it with the client,
     * the SQL and key-value databases in the payload of the client. A client
     * registered through POST /register (dynamic-client-registration) has it
     * as tls_client_certificate_bound_access_tokens in registrationMetadata
     * instead.
     */
    tlsClientCertificateBoundAccessTokens?: boolean;
  }
}
