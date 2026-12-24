import { defineFeature } from '../feature.js';

export const jwtIntrospectionResponse = defineFeature({
  id: 'jwt-introspection-response',
  config: { introspectionSigningAlg: 'RS256' },
  discovery: (_issuer, config) => ({ introspection_signing_alg_values_supported: [config.introspectionSigningAlg] }),
});

declare module '../../config.js' {
  interface ProviderConfig {
    introspectionSigningAlg: 'RS256' | 'ES256';
  }
}
