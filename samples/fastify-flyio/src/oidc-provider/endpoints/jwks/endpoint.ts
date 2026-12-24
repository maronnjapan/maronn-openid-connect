import { defineEndpoint } from '../step.js';

export const endpoint = defineEndpoint({
  id: 'jwks',
  order: 20,
  label: 'JWKS',
  path: '/.well-known/jwks.json',
  methods: ['GET'],
  layer: 'metadata',
  group: { id: 'metadata', label: 'メタデータ' },
  spec: 'OIDC Discovery 1.0 §3 (jwks_uri)',
  rearrangeable: true,
  steps: [
    'collect-public-keys',
    'export-jwks',
    'respond',
  ],
  edges: {
    chain: true,
  },
});
