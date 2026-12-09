import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../test-support/context.js';
import { registerClient } from '../../db/memory/clients.js';
import { createEmptyDatabase } from '../../db/memory/database.js';
import { dynamicClientRegistrationConfig } from './config.js';
import { registerApp } from './endpoints/register/pipeline.js';
import { dynamicClientRegistration } from './feature.js';
import { dynamicClientStore } from './store.js';

const RSA_KEY = { kty: 'RSA', use: 'sig', alg: 'RS256', kid: 'dynamic-key', n: 'AQAB', e: 'AQAB' };

describe('dynamicClientRegistration', () => {
  // RFC 7591 §3: POST /register, with the CORS policy of the token endpoint.
  it('should serve POST /register', () => {
    expect(dynamicClientRegistration.routes).toEqual([
      { path: '/register', app: registerApp, methods: ['POST'], cors: 'protected' },
    ]);
  });

  // OIDC Discovery 1.0 §3: registration_endpoint.
  it('should advertise the registration endpoint of the issuer', () => {
    expect(dynamicClientRegistration.discovery('https://op.example.com')).toEqual({
      registration_endpoint: 'https://op.example.com/register',
    });
  });

  describe('context', () => {
    it('should extend the defaults of config.ts with the dynamicClientRegistration option: scalars and policy functions replaced, lists added to', async () => {
      const verifyInitialAccessToken = async () => true;
      const { deps } = await providerDependencies({
        options: {
          dynamicClientRegistration: {
            maxRegisteredClients: 5,
            verifyInitialAccessToken,
            tokenEndpointAuthMethods: ['tls_client_auth'],
          },
        },
      });

      expect(deps.dynamicClientRegistrationConfig).toEqual({
        ...dynamicClientRegistrationConfig,
        maxRegisteredClients: 5,
        verifyInitialAccessToken,
        tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none', 'tls_client_auth'],
      });
      expect(deps.dynamicClientStore).toBe(dynamicClientStore);
    });

    it('should resolve a dynamically registered client after the configured clients, for /authorize and /token', async () => {
      const db = createEmptyDatabase();
      await registerClient(db, { clientId: 'static-rp', redirectUris: ['https://static.example.com/cb'] });
      await dynamicClientStore.save({ clientId: 'dcr-feature-test', redirectUris: ['https://dynamic.example.com/cb'] });
      const { deps } = await providerDependencies({ db });

      const found = await Promise.all([
        deps.clientResolver.findClient('static-rp'),
        deps.clientResolver.findClient('dcr-feature-test'),
        deps.tokenClientResolver.findClient('dcr-feature-test'),
      ]);

      expect(found).toEqual([
        { clientId: 'static-rp', redirectUris: ['https://static.example.com/cb'] },
        { clientId: 'dcr-feature-test', redirectUris: ['https://dynamic.example.com/cb'] },
        { clientId: 'dcr-feature-test', redirectUris: ['https://dynamic.example.com/cb'] },
      ]);
    });

    // RFC 7591 §2 jwks: the keys of a registration reach the processes that verify with them.
    it('should resolve the keys of a dynamic registration after those of the configured clients', async () => {
      const db = createEmptyDatabase();
      await registerClient(db, {
        clientId: 'static-rp',
        redirectUris: ['https://static.example.com/cb'],
        keys: { request_object: { keys: [{ ...RSA_KEY, kid: 'static-key' }] } },
      });
      await dynamicClientStore.save({
        clientId: 'dcr-feature-keys',
        redirectUris: ['https://dynamic.example.com/cb'],
        keys: { request_object: { keys: [RSA_KEY] } },
      });
      const { deps } = await providerDependencies({ db });

      const found = await Promise.all([
        deps.clientKeyResolver.findClientKeys('static-rp', 'request_object'),
        deps.clientKeyResolver.findClientKeys('dcr-feature-keys', 'request_object'),
        deps.clientKeyResolver.findClientKeys('dcr-feature-keys', 'dpop'),
      ]);

      expect(found).toEqual([{ keys: [{ ...RSA_KEY, kid: 'static-key' }] }, { keys: [RSA_KEY] }, { keys: [] }]);
    });
  });
});
