import { defineFeature } from '../feature';

/**
 * OAuth 2.0 Authorization Server Metadata (RFC 8414): GET
 * /.well-known/oauth-authorization-server, the same document as
 * /.well-known/openid-configuration, for every origin (CORS '*'). The Route
 * Handler is in the route group app/(oauth-authorization-server-metadata)/.
 */
export const oauthAuthorizationServerMetadata = defineFeature({
  id: 'oauth-authorization-server-metadata',
});
