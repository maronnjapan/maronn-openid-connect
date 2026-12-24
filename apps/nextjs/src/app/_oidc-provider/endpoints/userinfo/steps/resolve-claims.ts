import {
  type AccessTokenInfo,
  resolveUserInfoClaims,
  filterClaimsByScope,
  applyRequestedClaims,
  type UserInfoResponse,
} from '../../../core';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'resolve-claims',
  endpoint: 'userinfo',
  kind: 'resolve',
  label: 'トークンで開示できるクレームを決める',
  spec: 'OIDC Core 1.0 §5.4 / §5.5',
  function: 'resolveUserInfoResponseClaims',
  consumes: ['tokenInfo'],
  produces: ['claims'],
  removable: false,
});

export async function resolveUserInfoResponseClaims(
  deps: Pick<ProviderDependencies, 'userClaimsResolver'>,
  tokenInfo: AccessTokenInfo,
): Promise<UserInfoResponse> {
  const userClaimsResolver = deps.userClaimsResolver;

  // [^userinfo.resolve-claims.1]
  const userClaims = await resolveUserInfoClaims(tokenInfo, userClaimsResolver);

  // [^userinfo.resolve-claims.2]
  const scopedResponse = filterClaimsByScope(userClaims, tokenInfo.scope);

  // [^userinfo.resolve-claims.3]
  return applyRequestedClaims(scopedResponse, userClaims, tokenInfo.claims);
}
