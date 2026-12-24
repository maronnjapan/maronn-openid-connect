import { defineFeature } from '../feature';
import { publishedMtlsEndpointAliases } from '../../mtls-endpoint-aliases';
import { SELF_SIGNED_TLS_CLIENT_AUTH_METHOD, TLS_CLIENT_AUTH_METHOD } from './client-auth';
import './config';

export const mtls = defineFeature({
  id: 'mtls',
  discovery: (_issuer, config) => {
    const aliases = publishedMtlsEndpointAliases(config);
    return {
      tls_client_certificate_bound_access_tokens: true,
      token_endpoint_auth_methods_supported: [TLS_CLIENT_AUTH_METHOD, SELF_SIGNED_TLS_CLIENT_AUTH_METHOD],
      ...(Object.keys(aliases).length === 0 ? {} : { mtls_endpoint_aliases: aliases }),
    };
  },
});
