import { defineFeature } from '../feature.js';
import { dynamicClientRegistrationConfig, extendDynamicClientRegistrationConfig } from './config.js';
import './dependencies.js';
import { registerRoute } from './endpoints/register/pipeline.js';
import {
  dynamicClientStore,
  withDynamicallyRegisteredClientKeys,
  withDynamicallyRegisteredClients,
} from './store.js';

export const dynamicClientRegistration = defineFeature({
  id: 'dynamic-client-registration',
  routes: [registerRoute],
  discovery: (issuer) => ({ registration_endpoint: `${issuer}/register` }),
  context: ({ deps, options, stores }) => {
    const store = stores.dynamicClientStore ?? dynamicClientStore;
    return {
      dynamicClientStore: store,
      dynamicClientRegistrationConfig: extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, options.dynamicClientRegistration),
      clientResolver: withDynamicallyRegisteredClients(deps.clientResolver, store),
      tokenClientResolver: withDynamicallyRegisteredClients(deps.tokenClientResolver, store),
      clientKeyResolver: withDynamicallyRegisteredClientKeys(deps.clientKeyResolver, store),
    };
  },
});
