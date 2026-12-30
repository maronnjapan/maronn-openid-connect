import { dpopProofOf } from '../../features/dpop/request.js';
import { readDpopUserInfoRequest } from '../../features/dpop/steps/read-dpop-access-token.js';
import { verifyDpopUserInfoAccess } from '../../features/dpop/steps/verify-dpop-access-token.js';
import { mtlsRequestOf } from '../../features/mtls/request.js';
import { verifyCertificateBoundUserInfoAccess } from '../../features/mtls/steps/verify-certificate-bound-access-token.js';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
  type ResponseHeaders,
} from '../handler.js';
import { userInfoRequestOf } from './request.js';
import { BEARER_CHALLENGE, type UserInfoChallenges } from './response.js';
import { buildUserInfoResponse } from './steps/build-response.js';
import { parseUserInfoRequest } from './steps/parse-access-token.js';
import { resolveUserInfoToken } from './steps/resolve-access-token.js';
import { resolveUserInfoResponseClaims } from './steps/resolve-claims.js';
import { respondUserInfoError } from './steps/respond-error.js';
import { respondUserInfo } from './steps/respond.js';

export const userinfoRoute = {
  path: '/userinfo',
  handlers: { GET: handleUserInfoRequest, POST: handleUserInfoRequest },
  cors: 'protected',
} satisfies ProviderRoute;

async function handleUserInfoRequest({ deps, request }: EndpointInput): Promise<ProviderResponse> {
  const responseHeaders: ResponseHeaders = {};
  return toResponse(await userinfo(deps, request, responseHeaders), responseHeaders);
}

async function userinfo(deps: ProviderDependencies, request: ProviderRequest, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  // [^userinfo.pipeline.1]
  const challenges: UserInfoChallenges = { offered: [BEARER_CHALLENGE], scheme: BEARER_CHALLENGE.scheme };
  // [^userinfo.pipeline.2]
  const userInfoRequest = await userInfoRequestOf(request);
  try {
    const { dpopAccessToken, dpopJkt } = await readDpopUserInfoRequest(deps, userInfoRequest, dpopProofOf(request), challenges, responseHeaders);

    // [^userinfo.pipeline.3]
    const accessToken = dpopAccessToken ?? parseUserInfoRequest(userInfoRequest);

    const tokenInfo = await resolveUserInfoToken(deps, accessToken);

    verifyDpopUserInfoAccess(tokenInfo, dpopJkt);

    await verifyCertificateBoundUserInfoAccess(tokenInfo, mtlsRequestOf(request));

    const claims = await resolveUserInfoResponseClaims(deps, tokenInfo);

    const userInfoResponse = await buildUserInfoResponse(deps, tokenInfo, claims);

    return respondUserInfo(userInfoResponse);
  } catch (error) {
    return respondUserInfoError(error, challenges);
  }
}
