import { defineFeature } from '../feature';
import './config';

export const refreshToken = defineFeature({
  id: 'refresh-token',
  config: { refreshTokenRotationEnabled: true },
  token: { grants: ['refresh_token'] },
  discovery: () => ({ scopes_supported: ['offline_access'] }),
});
