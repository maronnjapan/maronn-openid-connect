import {
  type TokenRequestParams,
  type TokenClientInfo,
  validateGrantTypeSupported,
  validateClientGrantType,
} from '../../../core';
import { features } from '../../../features/enabled';
import { tokenGrantsOf } from '../../../features/feature';
import { step } from '../../step';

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
  const grantType = validateGrantTypeSupported(params.grant_type, [
    'authorization_code',
    ...tokenGrantsOf(features),
  ]);

  validateClientGrantType(tokenClient, grantType);

  return grantType;
}
