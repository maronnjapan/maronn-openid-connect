import { defineFeature } from '../feature.js';
import './dependencies.js';
import { introspectionRoute } from './endpoints/introspection/pipeline.js';
import { createIntrospectionResolvers } from './resolvers.js';

export const introspection = defineFeature({
  id: 'introspection',
  routes: [introspectionRoute],
  discovery: (issuer, config) => ({
    introspection_endpoint: `${issuer}/introspect`,
    introspection_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'private_key_jwt'],
    introspection_endpoint_auth_signing_alg_values_supported: [...config.tokenEndpointAuthSigningAlgValuesSupported],
  }),
  context: ({ stores }) => createIntrospectionResolvers(stores),
});
