import { DEVICE_CODE_GRANT_TYPE } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { defineFeature } from '../feature';
import './dependencies';
import { deviceAuthorizationStore } from './store';

export const deviceAuthorizationGrant = defineFeature({
  id: 'device-authorization-grant',
  discovery: (issuer) => ({
    device_authorization_endpoint: `${issuer}/device_authorization`,
  }),
  context: { deviceAuthorizationStore },
  token: { grants: [DEVICE_CODE_GRANT_TYPE] },
});
