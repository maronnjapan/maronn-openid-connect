import { defineFeature } from '../feature';
import './config';

/**
 * EXPERIMENTAL — OpenID Connect RP-Initiated Logout 1.0: the end session
 * endpoint GET|POST /logout and its confirmation POST /logout/approve.
 * A client registers its post_logout_redirect_uri values as client metadata
 * (config.ts), or through POST /register with dynamic-client-registration.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable: it
 * may change in a breaking way between releases.
 */
export const rpInitiatedLogout = defineFeature({
  id: 'rp-initiated-logout',
  // RP-Initiated Logout 1.0 §2.1 metadata.
  discovery: (issuer) => ({ end_session_endpoint: `${issuer}/logout` }),
});
