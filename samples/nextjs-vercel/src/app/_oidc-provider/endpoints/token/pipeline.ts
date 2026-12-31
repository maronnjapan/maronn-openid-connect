import { redeemCibaRequest } from '../../features/ciba/steps/dispatch-ciba';
import { issueClientCredentialsToken } from '../../features/client-credentials/steps/dispatch-client-credentials';
import { redeemDeviceCode } from '../../features/device-authorization-grant/steps/dispatch-device-code';
import { decideRefreshTokenIssuance } from '../../features/refresh-token/steps/decide-refresh-token-issuance';
import { issueRefreshToken } from '../../features/refresh-token/steps/issue-refresh-token';
import { revokeRotatedRefreshToken } from '../../features/refresh-token/steps/revoke-rotated-refresh-token';
import { validateRefreshTokenGrant } from '../../features/refresh-token/steps/validate-refresh-token-grant';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
} from '../handler';
import { tokenRequestOf } from './request';
import { authenticateTokenClient } from './steps/authenticate-client';
import { buildTokenResponse } from './steps/build-token-response';
import { issueAccessToken } from './steps/issue-access-token';
import { issueIdToken } from './steps/issue-id-token';
import { parseTokenRequest } from './steps/parse-request';
import { requireSenderConstraint } from './steps/require-sender-constraint';
import { persistAccessToken } from './steps/persist-access-token';
import { resolveTokenAcrAmr } from './steps/resolve-acr-amr';
import { resolveTokenSubject } from './steps/resolve-subject';
import { respondTokenError } from './steps/respond-error';
import { respondToken } from './steps/respond';
import { selectTokenSigningKeys } from './steps/select-signing-keys';
import { validateAuthorizationCodeGrant } from './steps/validate-authorization-code-grant';
import { validateTokenGrantType } from './steps/validate-grant-type';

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
