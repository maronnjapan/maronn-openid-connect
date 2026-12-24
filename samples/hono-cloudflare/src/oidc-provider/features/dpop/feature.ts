import { defineFeature } from '../feature.js';
import { dpopConfigDefaults, dpopSigningAlgsOf } from './config.js';
import './dependencies.js';

export const dpop = defineFeature({
  id: 'dpop',
  config: dpopConfigDefaults,
  discovery: (_issuer, config) => {
    const algs = dpopSigningAlgsOf(config);
    return algs.length === 0 ? {} : { dpop_signing_alg_values_supported: [...algs] };
  },
  context: ({ options }) => ({ dpopNonceSecret: options.dpopNonceSecret }),
  cors: { allowHeaders: ['DPoP'], exposeHeaders: ['WWW-Authenticate', 'DPoP-Nonce'] },
});
