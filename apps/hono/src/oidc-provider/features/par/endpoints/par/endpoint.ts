import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'par',
  order: 110,
  label: 'PAR エンドポイント',
  path: '/par',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'pushed-authorization', label: 'PAR（RFC 9126）' },
  spec: 'RFC 9126 §2',
  feature: 'par',
  rearrangeable: true,
  initial: ['request', 'responseHeaders'],
  steps: [
    'parse-request',
    'require-pushed-dpop-nonce',
    'authenticate-mtls-pushing-client',
    'authenticate-client',
    'bind-pushed-dpop-key',
    'validate-request',
    'store-request',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'par', to: 'authorize', label: 'request_uri', kind: 'flow', order: 10 },
  ],
});
