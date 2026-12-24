import { WAG_DRAFT_02_GRANT_PROFILE, WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
import { defineFeature } from '../feature.js';

export const wagDraft02 = defineFeature({
  id: 'wag-draft-02',
  token: { grants: [WAG_DRAFT_02_GRANT_TYPE] },
  discovery: () => ({
    authorization_grant_profiles_supported: [WAG_DRAFT_02_GRANT_PROFILE],
  }),
});
