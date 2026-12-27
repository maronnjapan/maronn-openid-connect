import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'ciba',
  order: 160,
  label: 'CIBA の認証デバイス画面',
  path: '/ciba',
  methods: ['GET', 'POST'],
  layer: 'browser',
  group: { id: 'backchannel-authentication', label: 'CIBA（ポーリングモード）' },
  spec: 'CIBA Core 1.0 §7.1',
  feature: 'ciba',
  rearrangeable: false,
  initial: ['input'],
  steps: [
    'prepare-device',
    'submit-decision',
  ],
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'ciba', to: 'login', label: 'ログインが必要', kind: 'branch', order: 152 },
    { from: 'login', to: 'ciba', label: 'ログイン後に一覧へ', kind: 'flow', order: 154 },
  ],
});
