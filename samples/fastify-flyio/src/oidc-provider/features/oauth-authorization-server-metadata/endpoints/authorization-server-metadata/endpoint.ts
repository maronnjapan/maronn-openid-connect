import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'authorization-server-metadata',
  order: 15,
  label: '認可サーバーのメタデータ',
  path: '/.well-known/oauth-authorization-server',
  methods: ['GET'],
  layer: 'metadata',
  group: { id: 'metadata', label: 'メタデータ' },
  spec: 'RFC 8414 §3',
  feature: 'oauth-authorization-server-metadata',
  rearrangeable: true,
  steps: [
    'collect-signing-algorithms',
    'build-metadata',
    'respond',
  ],
  edges: {
    chain: true,
  },
});
