import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'login-google',
  order: 50,
  label: 'Google ログインのコールバック（login_uri）',
  path: '/login/google',
  methods: ['POST'],
  layer: 'browser',
  group: { id: 'google-login', label: 'Google でログイン（拡張）' },
  feature: 'google-login',
  rearrangeable: false,
  initial: ['input'],
  steps: [
    'verify-google-callback',
    'load-transaction',
    'decide-login-completion',
    'discard-session-for-fresh-login',
    'establish-session',
    'return-to-screen',
    'hand-off-to-consent',
  ],
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'login', to: 'login-google', label: 'Google でログイン', kind: 'flow', order: 60 },
    { from: 'login-google', to: 'consent', label: '認証済み', kind: 'flow', order: 70 },
    { from: 'login-google', to: 'login', label: '次の方式が必要', kind: 'branch', order: 75 },
  ],
});
