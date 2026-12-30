import { dpopProofOf } from '../../features/dpop/request';
import { readDpopUserInfoRequest } from '../../features/dpop/steps/read-dpop-access-token';
import { verifyDpopUserInfoAccess } from '../../features/dpop/steps/verify-dpop-access-token';
import { mtlsRequestOf } from '../../features/mtls/request';
import { verifyCertificateBoundUserInfoAccess } from '../../features/mtls/steps/verify-certificate-bound-access-token';
import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
  type ResponseHeaders,
} from '../handler';
import { userInfoRequestOf } from './request';
import { BEARER_CHALLENGE, type UserInfoChallenges } from './response';
import { buildUserInfoResponse } from './steps/build-response';
import { parseUserInfoRequest } from './steps/parse-access-token';
import { resolveUserInfoToken } from './steps/resolve-access-token';
import { resolveUserInfoResponseClaims } from './steps/resolve-claims';
import { respondUserInfoError } from './steps/respond-error';
import { respondUserInfo } from './steps/respond';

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
