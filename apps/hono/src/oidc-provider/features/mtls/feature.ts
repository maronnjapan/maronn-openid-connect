import { defineFeature } from '../feature.js';
import { publishedMtlsEndpointAliases } from '../../mtls-endpoint-aliases.js';
import './config.js';

/**
 * EXTENSION (mtls) — OAuth 2.0 Mutual-TLS Client Authentication and
 * Certificate-Bound Access Tokens (RFC 8705).
 * The OP does not terminate TLS and does not verify certificates: the TLS
 * terminating reverse proxy in front of it hands the client certificate of
 * the handshake over with each request, as generated in the Client-Cert
 * header of RFC 9440 (request.ts takes the header out, certificate.ts reads
 * it). Run the OP behind a trusted terminator that removes or overwrites the
 * Client-Cert header a client sent (RFC 9440 §4). Where the certificate
 * arrives another way, change mtlsRequestOf() (request.ts) and
 * readClientCertificate() (certificate.ts).
 * The token endpoint binds the access tokens of a client registered with
 * tlsClientCertificateBoundAccessTokens
 * (tls_client_certificate_bound_access_tokens, ./config.ts) to the client
 * certificate of the token request (the [bind-client-certificate] block of
 * endpoints/token/pipeline.ts, whose step is
 * steps/bind-client-certificate.ts): cnf x5t#S256 in the token and in its
 * stored record, token_type Bearer. The block rejects a token request of
 * such a client without a client certificate, or with a DPoP header
 * (invalid_request). The tokens of any other client are not bound to a
 * certificate, even when it presents one: the dpop feature decides their
 * binding as before.
 * The UserInfo endpoint lets a certificate-bound token be used only with its
 * certificate (the [verify-certificate-bound-access-token] block of
 * endpoints/userinfo/pipeline.ts): any other request is answered with 401
 * invalid_token.
 * With dynamic-client-registration, the client registration endpoint
 * registers tls_client_certificate_bound_access_tokens (the
 * [validate-mtls-client-metadata] block of
 * features/dynamic-client-registration/endpoints/register/pipeline.ts, whose
 * step is steps/validate-mtls-client-metadata.ts) and rejects a registration
 * that sets it together with dpop_bound_access_tokens.
 * The feature advertises tls_client_certificate_bound_access_tokens and the
 * aliases of the endpoints for clients of mutual TLS (mtls_endpoint_aliases,
 * config.mtlsEndpointAliases, ../../mtls-endpoint-aliases.ts) in discovery.
 * The checks it calls are the modules of this directory (certificate.ts and
 * binding.ts), to be changed here when the policy changes.
 */
export const mtls = defineFeature({
  id: 'mtls',
  // RFC 8705 §3.3: the OP issues certificate-bound access tokens. §5: the
  // aliases of the endpoints a client of mutual TLS calls, left out when the
  // settings name none.
  discovery: (_issuer, config) => {
    const aliases = publishedMtlsEndpointAliases(config);
    return {
      tls_client_certificate_bound_access_tokens: true,
      ...(Object.keys(aliases).length === 0 ? {} : { mtls_endpoint_aliases: aliases }),
    };
  },
});
