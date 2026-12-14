import { defineFeature } from '../feature';

/**
 * EXPERIMENTAL — JWT Response for OAuth Token Introspection (RFC 9701): the
 * introspection endpoint answers a request whose Accept header names
 * application/token-introspection+jwt with a signed JWT, in the
 * sign-response block of (introspection)/introspect/route.ts. It needs the
 * introspection feature, whose endpoint carries the response. A request
 * that does not name that media type is answered exactly as before.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it
 * may change in a breaking way between releases.
 */
export const jwtIntrospectionResponse = defineFeature({
  id: 'jwt-introspection-response',
  config: { introspectionSigningAlg: 'RS256' },
  discovery: (_issuer, config) => ({ introspection_signing_alg_values_supported: [config.introspectionSigningAlg] }),
});

declare module '../../config' {
  interface ProviderConfig {
    introspectionSigningAlg: 'RS256' | 'ES256';
  }
}
