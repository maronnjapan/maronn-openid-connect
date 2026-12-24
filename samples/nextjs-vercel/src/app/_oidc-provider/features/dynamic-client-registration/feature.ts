import { defineFeature } from '../feature';
import { dynamicClientRegistrationConfig, extendDynamicClientRegistrationConfig } from './config';
import './dependencies';
import {
  dynamicClientStore,
  withDynamicallyRegisteredClientKeys,
  withDynamicallyRegisteredClients,
} from './store';

export const dynamicClientRegistration = defineFeature({
  id: 'dynamic-client-registration',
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
