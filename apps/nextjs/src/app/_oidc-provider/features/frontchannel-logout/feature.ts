import { defineFeature } from '../feature';
import './config';
import { frontchannelLogoutUrisOf } from './logout-uris';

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
