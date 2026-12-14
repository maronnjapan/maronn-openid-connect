import { describe, expect, it } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context.js';
import { createProviderConfig } from '../../config.js';
import { configOf, discoveryOf, tokenGrantsOf } from '../feature.js';
import { authorizationServerMetadataApp } from './endpoints/authorization-server-metadata/pipeline.js';
import { oauthAuthorizationServerMetadata } from './feature.js';

describe('oauth-authorization-server-metadata', () => {
  describe('routes', () => {
    // RFC 8414 §3: GET /.well-known/oauth-authorization-server, a public document like the discovery one.
    it('should serve GET /.well-known/oauth-authorization-server with the public CORS policy', () => {
      expect(oauthAuthorizationServerMetadata.routes).toEqual([
        {
          path: '/.well-known/oauth-authorization-server',
          app: authorizationServerMetadataApp,
          methods: ['GET'],
          cors: 'public',
        },
      ]);
    });
  });

  describe('discovery, config and token', () => {
    it('should add no metadata, no provider settings and no token grants', () => {
      expect(discoveryOf([oauthAuthorizationServerMetadata], {}, TEST_ISSUER, createProviderConfig({ issuer: TEST_ISSUER }))).toEqual({});
      expect(configOf([oauthAuthorizationServerMetadata])).toEqual({});
      expect(tokenGrantsOf([oauthAuthorizationServerMetadata])).toEqual([]);
    });
  });
});
