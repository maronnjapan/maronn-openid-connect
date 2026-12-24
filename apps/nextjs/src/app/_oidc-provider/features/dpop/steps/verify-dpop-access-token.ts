import type { AccessTokenInfo } from '../../../core';
import { step } from '../../../endpoints/step';
import { readDpopJkt } from '../binding';
import { userInfoEndpointErrorOf } from '../error-responses';
import { validateDpopAccessTokenBinding } from '../resource';

export const meta = step({
  id: 'verify-dpop-access-token',
  endpoint: 'userinfo',
  feature: 'dpop',
  kind: 'validate',
  label: 'トークンを束縛した鍵と提示の仕方を照らし合わせる',
  spec: 'RFC 9449 §7.1 / §7.2',
  function: 'verifyDpopUserInfoAccess',
  consumes: ['tokenInfo', 'dpopJkt'],
  produces: [],
  removable: false,
  after: ['resolve-access-token'],
  before: ['resolve-claims'],
});

export function verifyDpopUserInfoAccess(tokenInfo: AccessTokenInfo, dpopJkt: string | undefined): void {
  try {
    validateDpopAccessTokenBinding(readDpopJkt(tokenInfo), dpopJkt);
  } catch (error) {
    throw userInfoEndpointErrorOf(error);
  }
}
