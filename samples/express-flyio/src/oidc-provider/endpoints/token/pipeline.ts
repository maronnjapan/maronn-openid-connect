import { redeemCibaRequest } from '../../features/ciba/steps/dispatch-ciba.js';
import { issueClientCredentialsToken } from '../../features/client-credentials/steps/dispatch-client-credentials.js';
import { redeemDeviceCode } from '../../features/device-authorization-grant/steps/dispatch-device-code.js';
import { decideRefreshTokenIssuance } from '../../features/refresh-token/steps/decide-refresh-token-issuance.js';
import { issueRefreshToken } from '../../features/refresh-token/steps/issue-refresh-token.js';
import { revokeRotatedRefreshToken } from '../../features/refresh-token/steps/revoke-rotated-refresh-token.js';
import { validateRefreshTokenGrant } from '../../features/refresh-token/steps/validate-refresh-token-grant.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../handler.js';
import { tokenRequestOf } from './request.js';
import { authenticateTokenClient } from './steps/authenticate-client.js';
import { buildTokenResponse } from './steps/build-token-response.js';
import { issueAccessToken } from './steps/issue-access-token.js';
import { issueIdToken } from './steps/issue-id-token.js';
import { parseTokenRequest } from './steps/parse-request.js';
import { requireSenderConstraint } from './steps/require-sender-constraint.js';
import { persistAccessToken } from './steps/persist-access-token.js';
import { resolveTokenAcrAmr } from './steps/resolve-acr-amr.js';
import { resolveTokenSubject } from './steps/resolve-subject.js';
import { respondTokenError } from './steps/respond-error.js';
import { respondToken } from './steps/respond.js';
import { selectTokenSigningKeys } from './steps/select-signing-keys.js';
import { validateAuthorizationCodeGrant } from './steps/validate-authorization-code-grant.js';
import { validateTokenGrantType } from './steps/validate-grant-type.js';

export const tokenRoute = {
  path: '/token',
  handlers: { POST: handleTokenRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleTokenRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  return toResponse(await token(deps, request));
}

async function token(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  try {
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));

    const mutualTls = undefined;

    const { tokenClient, authenticatedClientId } = await authenticateTokenClient(deps, params, authorization, mutualTls);

    const certificateTokenBinding = undefined;

    const dpopTokenBinding = undefined;

    const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);

    const clientCredentialsResponse = await issueClientCredentialsToken(deps, params, tokenClient, tokenBinding);
    if (clientCredentialsResponse) return clientCredentialsResponse;

    const deviceGrantResponse = await redeemDeviceCode(deps, params, tokenClient, authenticatedClientId, tokenBinding);
    if (deviceGrantResponse) return deviceGrantResponse;

    const cibaGrantResponse = await redeemCibaRequest(deps, params, tokenClient, authenticatedClientId, tokenBinding);
    if (cibaGrantResponse) return cibaGrantResponse;

    const grantType = validateTokenGrantType(params, tokenClient);

    const refreshTokenRequest = await validateRefreshTokenGrant(deps, params, authenticatedClientId, grantType);

    const validatedRequest =
      refreshTokenRequest ?? (await validateAuthorizationCodeGrant(deps, params, authenticatedClientId));

    const { signingKey, idTokenSigningKey } = await selectTokenSigningKeys(deps, authenticatedClientId);

    const { subject, authTime, nonce } = await resolveTokenSubject(deps, validatedRequest);

    const refreshTokenDecision = decideRefreshTokenIssuance(deps, tokenClient, validatedRequest);

    const { acr, amr } = await resolveTokenAcrAmr(deps, { subject, validatedRequest });

    const { issuedAt, accessToken, accessTokenPayload, audience } = await issueAccessToken(deps, { signingKey, subject, validatedRequest, acr, binding: tokenBinding });

    const idToken = await issueIdToken(deps, { idTokenSigningKey, accessToken, subject, authTime, nonce, validatedRequest, issuedAt, acr, amr });

    await persistAccessToken(deps, { accessToken, accessTokenPayload, subject, validatedRequest, issuedAt, audience, acr, binding: tokenBinding });

    const refreshToken = await issueRefreshToken(deps, {
      decision: refreshTokenDecision,
      subject,
      authTime,
      nonce,
      validatedRequest,
      issuedAt,
      audience,
      acr,
      amr,
      binding: tokenBinding,
    });

    await revokeRotatedRefreshToken(deps, params, validatedRequest);

    const tokenResponse = buildTokenResponse(deps, { accessToken, idToken, refreshToken, validatedRequest, binding: tokenBinding });

    return respondToken(tokenResponse);
  } catch (error) {
    return respondTokenError(error);
  }
}
