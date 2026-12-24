import {
  resolveUserInfoAccessToken,
  validateUserInfoTokenExpiration,
  validateUserInfoScope,
  validateUserInfoAudience,
  type AccessTokenInfo,
} from '../../../core';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'resolve-access-token',
  endpoint: 'userinfo',
  kind: 'resolve',
  label: 'アクセストークンを取得して検証する',
  spec: 'OIDC Core 1.0 §5.3.1 / RFC 6750 §3.1 / RFC 9068 §4',
  function: 'resolveUserInfoToken',
  consumes: ['accessToken'],
  produces: ['tokenInfo'],
  removable: false,
});

export async function resolveUserInfoToken(deps: Pick<ProviderDependencies, 'accessTokenResolver' | 'config'>, accessToken: string): Promise<AccessTokenInfo> {
  const accessTokenResolver = deps.accessTokenResolver;

  // [^userinfo.resolve-access-token.1]
  const tokenInfo = await resolveUserInfoAccessToken(accessToken, accessTokenResolver);

  // [^userinfo.resolve-access-token.2]
  validateUserInfoTokenExpiration(tokenInfo);

  // [^userinfo.resolve-access-token.3]
  validateUserInfoScope(tokenInfo);

  // [^userinfo.resolve-access-token.4]
  validateUserInfoAudience(tokenInfo, `${deps.config.issuer}/userinfo`);

  return tokenInfo;
}
