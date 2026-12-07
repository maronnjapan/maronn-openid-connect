import { defineFeature } from '../feature';
import './dependencies';
import { dynamicClientRegistrationConfig } from './config';
import { dynamicClientStore, withDynamicallyRegisteredClientKeys, withDynamicallyRegisteredClients } from './store';

/**
 * Dynamic Client Registration (RFC 7591): app/(dynamic-client-registration)/register/.
 * The clients it issues, and the public keys of their jwks, resolve after the
 * clients of db/, so a static registration always wins.
 */
export const dynamicClientRegistration = defineFeature({
  id: 'dynamic-client-registration',
  // OIDC Discovery 1.0 §3: registration_endpoint.
  discovery: (issuer) => ({ registration_endpoint: `${issuer}/register` }),
  context: ({ deps }) => ({
    // The store and the settings its steps read (dependencies.ts). The settings
    // are the one object of the process (kept on globalThis in config.ts), so
    // what extendDynamicClientRegistrationConfig() changes where the app starts
    // reaches the steps too.
    dynamicClientStore,
    dynamicClientRegistrationConfig,
    // Dynamically registered clients, and their keys, resolve after the clients of db/.
    clientResolver: withDynamicallyRegisteredClients(deps.clientResolver),
    tokenClientResolver: withDynamicallyRegisteredClients(deps.tokenClientResolver),
    clientKeyResolver: withDynamicallyRegisteredClientKeys(deps.clientKeyResolver),
  }),
});
