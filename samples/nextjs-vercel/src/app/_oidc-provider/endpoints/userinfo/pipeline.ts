import {
  toResponse,
  type EndpointInput,
  type EndpointResponse,
  type ProviderDependencies,
  type ProviderRequest,
  type ProviderResponse,
  type ProviderRoute,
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
  return toResponse(await userinfo(deps, request));
}

async function userinfo(deps: ProviderDependencies, request: ProviderRequest): Promise<EndpointResponse> {
  const challenges: UserInfoChallenges = { offered: [BEARER_CHALLENGE], scheme: BEARER_CHALLENGE.scheme };
  const userInfoRequest = await userInfoRequestOf(request);
  try {
    const dpopAccessToken = undefined;

    const accessToken = dpopAccessToken ?? parseUserInfoRequest(userInfoRequest);

    const tokenInfo = await resolveUserInfoToken(deps, accessToken);

    const claims = await resolveUserInfoResponseClaims(deps, tokenInfo);

    const userInfoResponse = await buildUserInfoResponse(deps, tokenInfo, claims);

    return respondUserInfo(userInfoResponse);
  } catch (error) {
    return respondUserInfoError(error, challenges);
  }
}
