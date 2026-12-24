import { defineFeature } from '../feature';
import './config';
import { notifyBackchannelLogout } from './delivery';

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
