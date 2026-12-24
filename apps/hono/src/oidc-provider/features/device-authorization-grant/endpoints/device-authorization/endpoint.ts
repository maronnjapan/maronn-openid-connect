import { defineEndpoint } from '../../../../endpoints/step.js';

export const endpoint = defineEndpoint({
  id: 'device-authorization',
  order: 130,
  label: 'デバイス認可エンドポイント',
  path: '/device_authorization',
  methods: ['POST'],
  layer: 'api',
  group: { id: 'device-authorization', label: 'デバイス認可グラント（RFC 8628）' },
  spec: 'RFC 8628 §3.1 / §3.2',
  feature: 'device-authorization-grant',
  rearrangeable: true,
  initial: ['request'],
  steps: [
    'parse-request',
    'authenticate-mtls-device-client',
    'authenticate-client',
    'validate-request',
    'issue-device-code',
    'respond',
    'respond-error',
  ],
  errorStep: 'respond-error',
  edges: {
    chain: true,
  },
  journeys: [
    { from: 'device-authorization', to: 'device', label: 'user_code（エンドユーザー）', kind: 'flow', order: 130 },
    { from: 'device-authorization', to: 'token', label: 'device_code（ポーリング）', kind: 'flow', order: 140 },
  ],
});
