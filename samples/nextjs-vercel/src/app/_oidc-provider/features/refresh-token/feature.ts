import { defineFeature } from '../../feature';
import './config';

/**
 * The refresh_token grant (OAuth 2.1 §4.3), offline_access (OIDC Core 1.0 §11)
 * and refresh token rotation. The token endpoint calls it in its
 * (feature: refresh-token) blocks. With refreshTokenRotationEnabled
 * (./config.ts) false, the refresh_token grant issues no new refresh token
 * and leaves the presented one usable.
 */
export const refreshToken = defineFeature({
  id: 'refresh-token',
  // OAuth 2.1 §4.3.1: every refresh replaces the refresh token, and the reuse
  // of a replaced one revokes the grant (RFC 9700 §4.14.2).
  config: { refreshTokenRotationEnabled: true },
  token: { grants: ['refresh_token'] },
  // OIDC Core 1.0 §11: offline_access is advertised so relying parties (and the
  // OIDF Conformance Suite's oidcc-refresh-token module) know they may request
  // refresh tokens via 'scope=openid offline_access' with prompt=consent.
  // It is a refresh-token request scope, not a claim scope, so no matching
  // entry is added to claims_supported.
  discovery: () => ({ scopes_supported: ['offline_access'] }),
});
