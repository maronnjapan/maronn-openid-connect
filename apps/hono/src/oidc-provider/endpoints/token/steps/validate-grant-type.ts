import {
  type TokenRequestParams,
  type TokenClientInfo,
  validateGrantTypeSupported,
  validateClientGrantType,
} from '../../../core/index.js';
import { features } from '../../../features/enabled.js';
import { tokenGrantsOf } from '../../../features/feature.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'validate-grant-type',
  endpoint: 'token',
  kind: 'validate',
  label: 'grant_type を検証する',
  spec: 'RFC 6749 §5.2',
  function: 'validateTokenGrantType',
  consumes: ['params', 'tokenClient'],
  produces: ['grantType'],
  removable: false,
});

export function validateTokenGrantType(
  params: TokenRequestParams,
  tokenClient: TokenClientInfo,
): 'authorization_code' | 'refresh_token' {
  // [^token.validate-grant-type.1]
  const grantType = validateGrantTypeSupported(params.grant_type, [
    'authorization_code',
    ...tokenGrantsOf(features),
  ]);

  // [^token.validate-grant-type.2]
  validateClientGrantType(tokenClient, grantType);

  return grantType;
}
