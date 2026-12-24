import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'check-session',
  order: 175,
  label: 'check_session_iframe',
  path: '/session/check',
  methods: ['GET'],
  layer: 'browser',
  group: { id: 'session-management', label: 'Session Management 1.0' },
  spec: 'OpenID Connect Session Management 1.0 §3.2',
  feature: 'session-management',
  rearrangeable: false,
  initial: ['input'],
  steps: [
    'render-check-session-page',
    'check-message-origin',
  ],
  edges: {
    chain: false,
    extra: [
      { from: 'render-check-session-page', to: 'check-message-origin', label: 'iframe のスクリプトが尋ねる', kind: 'flow' },
    ],
  },
  journeys: [
    { from: 'authorize', to: 'check-session', label: 'session_state', kind: 'flow', order: 175 },
  ],
});
