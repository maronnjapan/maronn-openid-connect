import { defineFeature } from '../feature';
import './dependencies';
import { createRevocationResolvers } from './resolvers';

export const revocation = defineFeature({
  id: 'revocation',
  discovery: (issuer, config) => ({
    revocation_endpoint: `${issuer}/revoke`,
    revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'private_key_jwt'],
    revocation_endpoint_auth_signing_alg_values_supported: [...config.tokenEndpointAuthSigningAlgValuesSupported],
  }),
  context: ({ stores }) => ({ revocationResolvers: createRevocationResolvers(stores) }),
});
