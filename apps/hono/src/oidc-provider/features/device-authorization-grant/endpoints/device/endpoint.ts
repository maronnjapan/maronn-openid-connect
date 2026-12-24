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
    'submit-login',
    'submit-decision',
  ],
  edges: {
    chain: false,
    extra: [
      { from: 'prepare-user-code-form', to: 'submit-user-code', kind: 'flow' },
      { from: 'submit-user-code', to: 'submit-login', label: 'OP のセッションなし', kind: 'branch' },
      { from: 'submit-user-code', to: 'submit-decision', label: 'OP のセッションあり', kind: 'branch' },
      { from: 'submit-login', to: 'submit-decision', kind: 'flow' },
    ],
  },
});
