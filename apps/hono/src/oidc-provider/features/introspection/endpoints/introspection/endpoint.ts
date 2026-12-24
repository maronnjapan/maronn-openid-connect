import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'introspection',
  order: 90,
  label: 'トークンイントロスペクションエンドポイント',
  path: '/introspect',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'token-management', label: 'トークンの管理' },
  spec: 'RFC 7662 §2',
  feature: 'introspection',
  rearrangeable: true,
  initial: ['request'],
  steps: [
    'parse-request',
    'authenticate-mtls-introspection-client',
    'authenticate-client',
    'resolve-token',
    'build-response',
    'sign-response',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
    extra: [
      { from: 'sign-response', to: 'respond', label: 'application/token-introspection+jwt', kind: 'branch' },
    ],
  },
  journeys: [
    { from: 'token', to: 'introspection', label: 'token', kind: 'flow', order: 110 },
  ],
});
