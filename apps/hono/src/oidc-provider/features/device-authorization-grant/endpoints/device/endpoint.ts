import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'device',
  order: 140,
  label: 'デバイス認可の確認画面',
  path: '/device',
  methods: ['GET', 'POST'],
  layer: 'browser',
  group: { id: 'device-authorization', label: 'デバイス認可グラント（RFC 8628）' },
  spec: 'RFC 8628 §3.3',
  feature: 'device-authorization-grant',
  rearrangeable: false,
  initial: ['input'],
  steps: [
    'prepare-user-code-form',
    'submit-user-code',
    'prepare-approval',
    'submit-decision',
  ],
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'device', to: 'login', label: 'ログインが必要', kind: 'branch', order: 132 },
    { from: 'login', to: 'device', label: 'ログイン後に承認画面へ', kind: 'flow', order: 134 },
  ],
});
