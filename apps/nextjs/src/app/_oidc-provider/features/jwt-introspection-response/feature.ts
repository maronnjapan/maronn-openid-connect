import { defineFeature } from '../feature';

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
