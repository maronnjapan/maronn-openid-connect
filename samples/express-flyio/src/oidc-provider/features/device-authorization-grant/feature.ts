import { DEVICE_CODE_GRANT_TYPE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { defineFeature } from '../feature.js';
import './dependencies.js';
import { deviceApproveRoute, deviceLoginRoute, deviceRoute } from './endpoints/device/page.js';
import { deviceAuthorizationRoute } from './endpoints/device-authorization/pipeline.js';
import { deviceAuthorizationStore } from './store.js';

export const deviceAuthorizationGrant = defineFeature({
  id: 'device-authorization-grant',
  routes: [deviceAuthorizationRoute, deviceRoute, deviceLoginRoute, deviceApproveRoute],
  discovery: (issuer) => ({
    device_authorization_endpoint: `${issuer}/device_authorization`,
  }),
  context: { deviceAuthorizationStore },
  token: { grants: [DEVICE_CODE_GRANT_TYPE] },
});
