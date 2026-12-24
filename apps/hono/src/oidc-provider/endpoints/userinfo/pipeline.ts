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
    // [read-dpop-access-token] (feature: dpop) DPoP のチャレンジを並べ、DPoP スキームのアクセストークンを読んで DPoP proof を検証する — RFC 9449 §7.1 / §7.2 / §4.3 / §9
    const { dpopAccessToken, dpopJkt } = await readDpopUserInfoRequest(deps, userInfoRequest, dpopProofOf(request), challenges, responseHeaders);

    // [parse-access-token] Bearer トークンを読み取る — RFC 6750 §2.1 / §2.2
    // [^userinfo.pipeline.3]
    const accessToken = dpopAccessToken ?? parseUserInfoRequest(userInfoRequest);

    // [resolve-access-token] アクセストークンを取得して検証する — OIDC Core 1.0 §5.3.1 / RFC 6750 §3.1 / RFC 9068 §4
    const tokenInfo = await resolveUserInfoToken(deps, accessToken);

    // [verify-dpop-access-token] (feature: dpop) トークンを束縛した鍵と提示の仕方を照らし合わせる — RFC 9449 §7.1 / §7.2
    verifyDpopUserInfoAccess(tokenInfo, dpopJkt);

    // [verify-certificate-bound-access-token] (feature: mtls) トークンを束縛した証明書と提示された証明書を照らし合わせる — RFC 8705 §3
    await verifyCertificateBoundUserInfoAccess(tokenInfo, mtlsRequestOf(request));

    // [resolve-claims] トークンで開示できるクレームを決める — OIDC Core 1.0 §5.4 / §5.5
    const claims = await resolveUserInfoResponseClaims(deps, tokenInfo);

    // [build-response] レスポンスを組み立てる（JSON か署名付き JWT） — OIDC Core 1.0 §5.3.2
    const userInfoResponse = await buildUserInfoResponse(deps, tokenInfo, claims);

    // [respond] 応答する（no-store） — RFC 6750 §5.2
    return respondUserInfo(userInfoResponse);
  } catch (error) {
    return respondUserInfoError(error, challenges);
  }
}
