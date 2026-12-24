import { defineFeature } from '../feature.js';
import { authorizationServerMetadataRoute } from './endpoints/authorization-server-metadata/pipeline.js';

export const oauthAuthorizationServerMetadata = defineFeature({
  id: 'oauth-authorization-server-metadata',
  routes: [authorizationServerMetadataRoute],
});
