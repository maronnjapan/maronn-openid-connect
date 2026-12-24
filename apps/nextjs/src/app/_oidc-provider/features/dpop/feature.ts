import { defineFeature } from '../feature';
import { dpopConfigDefaults, dpopSigningAlgsOf } from './config';
import './dependencies';

export const dpop = defineFeature({
  id: 'dpop',
  config: {
    ...dpopConfigDefaults,
    dpopNonceRequiredAtAuthorizationServer: process.env.OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER === '1',
    dpopNonceRequiredAtResourceServer: process.env.OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER === '1',
  },
  discovery: (_issuer, config) => {
    const algs = dpopSigningAlgsOf(config);
    return algs.length === 0 ? {} : { dpop_signing_alg_values_supported: [...algs] };
  },
  context: ({ options }) => ({ dpopNonceSecret: options.dpopNonceSecret ?? process.env.OIDC_DPOP_NONCE_SECRET }),
  cors: { allowHeaders: ['DPoP'], exposeHeaders: ['WWW-Authenticate', 'DPoP-Nonce'] },
});
