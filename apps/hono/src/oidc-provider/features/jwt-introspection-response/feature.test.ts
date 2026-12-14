import { describe, expect, it } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context.js';
import { createProviderConfig } from '../../config.js';
import { configOf, discoveryOf, routesOf, tokenGrantsOf, type Feature } from '../feature.js';
import { jwtIntrospectionResponse } from './feature.js';

describe('jwtIntrospectionResponse', () => {
  // RFC 9701 §7: authorization server metadata.
  describe('discovery', () => {
    it('should advertise RS256 by default', () => {
      expect(
        discoveryOf([jwtIntrospectionResponse], {}, TEST_ISSUER, createProviderConfig({ issuer: TEST_ISSUER })),
      ).toEqual({ introspection_signing_alg_values_supported: ['RS256'] });
    });

    it('should advertise only the configured algorithm for signed introspection responses', () => {
      const config = createProviderConfig({ issuer: TEST_ISSUER, introspectionSigningAlg: 'ES256' });
      expect(discoveryOf([jwtIntrospectionResponse], {}, TEST_ISSUER, config))
        .toEqual({ introspection_signing_alg_values_supported: ['ES256'] });
    });
  });

  // The response is answered by the introspection endpoint of the introspection feature.
  describe('routes, context, config and token', () => {
    it('should add only the default signing algorithm and no routes, context or grants', () => {
      expect(routesOf([jwtIntrospectionResponse])).toEqual([]);
      expect((jwtIntrospectionResponse as Feature).context).toBeUndefined();
      expect(configOf([jwtIntrospectionResponse])).toEqual({ introspectionSigningAlg: 'RS256' });
      expect(tokenGrantsOf([jwtIntrospectionResponse])).toEqual([]);
    });
  });
});
