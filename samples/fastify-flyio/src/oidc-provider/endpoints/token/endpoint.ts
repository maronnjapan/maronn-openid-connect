import { defineEndpoint } from '../step.js';

export const endpoint = defineEndpoint({
  id: 'token',
  order: 70,
  label: 'トークンエンドポイント',
  path: '/token',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'authorization-code', label: '認可コードフロー' },
  spec: 'OIDC Core 1.0 §3.1.3',
  rearrangeable: true,
  initial: ['request', 'responseHeaders'],
  steps: [
    'parse-request',
    'authenticate-client',
    'require-sender-constraint',
    'dispatch-client-credentials',
    'dispatch-device-code',
    'dispatch-ciba',
    'validate-grant-type',
    'validate-refresh-token-grant',
    'validate-authorization-code-grant',
    'select-signing-keys',
    'resolve-subject',
    'decide-refresh-token-issuance',
    'resolve-acr-amr',
    'issue-access-token',
    'issue-id-token',
    'persist-access-token',
    'issue-refresh-token',
    'revoke-rotated-refresh-token',
    'build-token-response',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
    forks: [
      { at: 'validate-grant-type', branches: [
        { step: 'validate-authorization-code-grant', label: 'authorization_code' },
        { step: 'validate-refresh-token-grant', label: 'refresh_token' },
      ] },
    ],
    fromKind: [
      { kind: 'dispatch', to: 'respond', label: '応答済み' },
    ],
  },
  journeys: [
    { from: 'token', to: 'userinfo', label: 'access_token', kind: 'flow', order: 100 },
  ],
});
