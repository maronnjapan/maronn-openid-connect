import { describe, expect, it } from 'vitest';
import { TEST_ISSUER, providerDependencies } from '../../../test-support/context.js';
import { accessTokenInfo } from '../../../test-support/feature-endpoints.js';
import { rs256Key, staticKeyProvider } from '../../../test-support/keys.js';
import { createProviderConfig } from '../../config.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { createProviderStores } from '../../db/memory/stores.js';
import { applyContextOf, configOf, discoveryOf, tokenGrantsOf } from '../feature.js';
import { revocationApp } from './endpoints/revocation/pipeline.js';
import { revocation } from './feature.js';

describe('revocation', () => {
  describe('routes', () => {
    // RFC 7009 §2: POST /revoke, with the token endpoint's CORS policy.
    it('should serve POST /revoke with the protected CORS policy', () => {
      expect(revocation.routes).toEqual([{ path: '/revoke', app: revocationApp, methods: ['POST'], cors: 'protected' }]);
    });
  });

  // RFC 8414 §2: revocation endpoint metadata.
  describe('discovery', () => {
    it('should advertise the endpoint under the issuer with the confidential client methods', () => {
      expect(discoveryOf([revocation], {}, TEST_ISSUER, createProviderConfig({ issuer: TEST_ISSUER }))).toEqual({
        revocation_endpoint: 'https://op.example.com/revoke',
        revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'private_key_jwt'],
        revocation_endpoint_auth_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      });
    });
  });

  describe('context', () => {
    it('should add revocation resolvers over the stores of the request to the dependencies', async () => {
      const db = createEmptyDatabase();
      const stores = createProviderStores(db);
      const accessToken = accessTokenInfo();
      await stores.accessTokenStore.set('at-1', accessToken);

      const deps = await applyContextOf([revocation], {
        deps: (await providerDependencies()).deps,
        options: { signingKeyProvider: staticKeyProvider(await rs256Key()) },
        stores,
      });
      const resolvers = deps.revocationResolvers;

      expect(await resolvers.findAccessToken('at-1')).toEqual(accessToken);
      await resolvers.revokeAccessToken('at-1');
      expect(db.accessTokens.has('at-1')).toBe(false);
    });
  });

  describe('config and token', () => {
    it('should add no provider settings and no token grants', () => {
      expect(configOf([revocation])).toEqual({});
      expect(tokenGrantsOf([revocation])).toEqual([]);
    });
  });
});
