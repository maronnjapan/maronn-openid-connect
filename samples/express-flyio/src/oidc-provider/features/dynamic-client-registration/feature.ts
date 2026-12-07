import { defineFeature } from '../feature.js';
import './dependencies.js';
import {
  dynamicClientRegistrationConfig,
  mergeDynamicClientRegistrationConfig,
  type DynamicClientRegistrationConfig,
} from './config.js';
import { registerApp } from './endpoints/register/pipeline.js';
import {
  dynamicClientStore,
  withDynamicallyRegisteredClientKeys,
  withDynamicallyRegisteredClients,
} from './store.js';

/**
 * EXPERIMENTAL — OAuth 2.0 Dynamic Client Registration (RFC 7591): POST
 * /register. The clients it issues are kept in an in-memory store
 * (store.ts) and resolved after the configured clients, so a static
 * registration always wins; the public keys a registration carried (jwks)
 * are handed out by the ClientKeyResolver the same way. Registration
 * management (RFC 7592) is not implemented. The settings, the optional
 * verifier functions (initial access token, software statement) and the
 * custom metadata are in config.ts.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it
 * may change in a breaking way between releases.
 */
export const dynamicClientRegistration = defineFeature({
  id: 'dynamic-client-registration',
  routes: [{ path: '/register', app: registerApp, methods: ['POST'], cors: 'protected' }],
  // OIDC Discovery 1.0 §3: registration_endpoint.
  discovery: (issuer) => ({ registration_endpoint: `${issuer}/register` }),
  context: ({ deps, options }) => ({
    dynamicClientStore,
    // The settings of config.ts with the dynamicClientRegistration option
    // (declared at the end of this file) laid over them.
    dynamicClientRegistrationConfig: mergeDynamicClientRegistrationConfig(
      dynamicClientRegistrationConfig,
      options.dynamicClientRegistration,
    ),
    // Dynamically registered clients, and their keys, resolve after the configured clients.
    clientResolver: withDynamicallyRegisteredClients(deps.clientResolver),
    tokenClientResolver: withDynamicallyRegisteredClients(deps.tokenClientResolver),
    clientKeyResolver: withDynamicallyRegisteredClientKeys(deps.clientKeyResolver),
  }),
});

declare module '../../app.js' {
  interface OidcProviderOptions {
    /**
     * EXPERIMENTAL (RFC 7591): extend the dynamic client registration
     * settings (dynamicClientRegistrationConfig in
     * features/dynamic-client-registration/config.ts) per deployment — for
     * example from environment variables — without editing the generated
     * file (mergeDynamicClientRegistrationConfig). The lists and the custom
     * metadata table gain the given values, the scalar settings and the
     * verifier functions (verifyInitialAccessToken, verifySoftwareStatement)
     * replace the generated ones, and an unset field keeps them.
     */
    dynamicClientRegistration?: Partial<DynamicClientRegistrationConfig>;
  }
}
