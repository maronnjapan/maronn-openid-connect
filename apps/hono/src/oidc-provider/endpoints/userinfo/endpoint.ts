import { defineEndpoint } from '../step.js';

export const endpoint = defineEndpoint({
  id: 'userinfo',
  order: 80,
  label: 'UserInfo エンドポイント',
  path: '/userinfo',
  methods: ['GET', 'POST'],
  layer: 'api',
  group: { id: 'authorization-code', label: '認可コードフロー' },
  spec: 'OIDC Core 1.0 §5.3',
  rearrangeable: true,
  initial: ['request', 'responseHeaders', 'challenges', 'userInfoRequest'],
  steps: [
    'read-dpop-access-token',
    'parse-access-token',
    'resolve-access-token',
    'verify-dpop-access-token',
    'verify-certificate-bound-access-token',
    'resolve-claims',
    'build-response',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
  },
});
