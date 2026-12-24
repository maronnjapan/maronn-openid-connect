import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'register',
  order: 120,
  label: 'クライアント登録エンドポイント',
  path: '/register',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'client-registration', label: '動的クライアント登録（RFC 7591）' },
  spec: 'RFC 7591 §3',
  feature: 'dynamic-client-registration',
  rearrangeable: true,
  initial: ['request'],
  steps: [
    'verify-initial-access-token',
    'check-request-headers',
    'parse-request',
    'verify-software-statement',
    'validate-metadata',
    'validate-dpop-client-metadata',
    'validate-mtls-client-metadata',
    'validate-post-logout-redirect-uris',
    'validate-backchannel-logout-metadata',
    'validate-frontchannel-logout-metadata',
    'store-client',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'register', to: 'authorize', label: 'client_id', kind: 'flow', order: 20 },
  ],
});
