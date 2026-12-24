import type { Feature } from './feature.js';
import { pkce } from './pkce/feature.js';
import { refreshToken } from './refresh-token/feature.js';
import { clientCredentials } from './client-credentials/feature.js';
import { introspection } from './introspection/feature.js';
import { revocation } from './revocation/feature.js';
import { requestObject } from './request-object/feature.js';
import { formPostResponseMode } from './form-post-response-mode/feature.js';
import { implicitFlow } from './implicit-flow/feature.js';
import { hybridFlow } from './hybrid-flow/feature.js';
import { oauthAuthorizationServerMetadata } from './oauth-authorization-server-metadata/feature.js';
import { deviceAuthorizationGrant } from './device-authorization-grant/feature.js';
import { ciba } from './ciba/feature.js';
import { dynamicClientRegistration } from './dynamic-client-registration/feature.js';
import { googleLogin } from './google-login/feature.js';

export const features: readonly Feature[] = [
  pkce,
  refreshToken,
  clientCredentials,
  introspection,
  revocation,
  requestObject,
  formPostResponseMode,
  implicitFlow,
  hybridFlow,
  oauthAuthorizationServerMetadata,
  deviceAuthorizationGrant,
  ciba,
  dynamicClientRegistration,
  googleLogin,
];
