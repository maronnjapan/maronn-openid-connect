import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'revocation',
  order: 100,
  label: 'トークン失効エンドポイント',
  path: '/revoke',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'token-management', label: 'トークンの管理' },
  spec: 'RFC 7009 §2',
  feature: 'revocation',
  rearrangeable: true,
  initial: ['request'],
  steps: [
    'parse-request',
    'authenticate-mtls-revocation-client',
    'authenticate-client',
    'resolve-token',
    'revoke-token',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'token', to: 'revocation', label: 'token', kind: 'flow', order: 120 },
  ],
});
