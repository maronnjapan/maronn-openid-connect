/**
 * The features of this provider, in the order their hooks apply.
 *
 * `maronn-oidc generate` writes this file with the features of --enable /
 * --disable, one import and one entry each. To remove a feature by hand,
 * delete its line in both places, its directory under features/, its route
 * group app/(<feature-id>)/, the owner blocks that name it in the pipelines
 * (with their imports) and the lines of its steps in the endpoint.ts files
 * (with the edges to and from them).
 */
import type { Feature } from './feature';
import { pkce } from './pkce/feature';
import { refreshToken } from './refresh-token/feature';
import { clientCredentials } from './client-credentials/feature';
import { introspection } from './introspection/feature';
import { revocation } from './revocation/feature';
import { requestObject } from './request-object/feature';
import { formPostResponseMode } from './form-post-response-mode/feature';
import { implicitFlow } from './implicit-flow/feature';
import { hybridFlow } from './hybrid-flow/feature';
import { oauthAuthorizationServerMetadata } from './oauth-authorization-server-metadata/feature';
import { par } from './par/feature';
import { tokenExchange } from './token-exchange/feature';
import { jarm } from './jarm/feature';
import { deviceAuthorizationGrant } from './device-authorization-grant/feature';
import { idJag } from './id-jag/feature';
import { wagDraft02 } from './wag-draft-02/feature';
import { ciba } from './ciba/feature';
import { jwtIntrospectionResponse } from './jwt-introspection-response/feature';
import { rpInitiatedLogout } from './rp-initiated-logout/feature';
import { backchannelLogout } from './backchannel-logout/feature';
import { frontchannelLogout } from './frontchannel-logout/feature';
import { sessionManagement } from './session-management/feature';
import { dynamicClientRegistration } from './dynamic-client-registration/feature';
import { googleLogin } from './google-login/feature';
import { dpop } from './dpop/feature';
import { mtls } from './mtls/feature';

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
  par,
  tokenExchange,
  jarm,
  deviceAuthorizationGrant,
  idJag,
  wagDraft02,
  ciba,
  jwtIntrospectionResponse,
  rpInitiatedLogout,
  backchannelLogout,
  frontchannelLogout,
  sessionManagement,
  dynamicClientRegistration,
  googleLogin,
  dpop,
  mtls,
];
