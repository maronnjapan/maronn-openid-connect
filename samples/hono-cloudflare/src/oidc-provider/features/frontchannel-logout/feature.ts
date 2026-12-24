import { defineFeature } from '../feature.js';
import './config.js';
import { frontchannelLogoutUrisOf } from './logout-uris.js';

export const frontchannelLogout = defineFeature({
  id: 'frontchannel-logout',
  discovery: () => ({
    frontchannel_logout_supported: true,
    frontchannel_logout_session_supported: true,
    claims_supported: ['sid'],
  }),
  session: {
    identifiesSessions: true,
    ended: frontchannelLogoutUrisOf,
  },
});
