import { defineFeature } from '../feature.js';
import './config.js';
import { notifyBackchannelLogout } from './delivery.js';

export const backchannelLogout = defineFeature({
  id: 'backchannel-logout',
  discovery: () => ({
    backchannel_logout_supported: true,
    backchannel_logout_session_supported: true,
    claims_supported: ['sid'],
  }),
  session: {
    identifiesSessions: true,
    ended: async (deps, input) => {
      await notifyBackchannelLogout(deps, input);
      return {};
    },
  },
});
