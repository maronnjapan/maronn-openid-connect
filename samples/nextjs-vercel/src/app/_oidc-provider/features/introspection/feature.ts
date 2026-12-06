import { defineFeature } from '../feature';
import './dependencies';
import { createIntrospectionResolvers } from './resolvers';

/**
 * OAuth 2.0 Token Introspection (RFC 7662): app/(introspection)/introspect/,
 * whose blocks call the steps of endpoints/introspection/steps/.
 */
export const introspection = defineFeature({
  id: 'introspection',
  // RFC 8414: the endpoint requires confidential client authentication.
  discovery: (issuer, config) => ({
    introspection_endpoint: `${issuer}/introspect`,
    introspection_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'private_key_jwt'],
    // RFC 8414 §2: the algs of private_key_jwt (OIDC Core 1.0 §9), the same as the token endpoint's.
    introspection_endpoint_auth_signing_alg_values_supported: [...config.tokenEndpointAuthSigningAlgValuesSupported],
  }),
  // The access and refresh tokens its steps look a presented token up in (dependencies.ts).
  context: ({ deps }) => createIntrospectionResolvers(deps.stores),
});
