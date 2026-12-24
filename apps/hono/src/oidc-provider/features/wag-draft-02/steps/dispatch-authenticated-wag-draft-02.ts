import { WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
import type { EndpointResponse } from '../../../endpoints/response.js';
import { step } from '../../../endpoints/step.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { redeemPresentedWagDraft02, type RedeemWagDraft02Dependencies } from '../redemption.js';

export const meta = step({
  id: 'dispatch-authenticated-wag-draft-02',
  endpoint: 'token',
  feature: 'wag-draft-02',
  kind: 'dispatch',
  label: 'クライアントを認証したリクエストの Workload Authorization Grant を引き換える',
  spec: 'WAG draft-02 §5 / RFC 7523 §3.1',
  function: 'redeemAuthenticatedWagDraft02',
  consumes: ['params'],
  produces: [],
  removable: false,
  after: ['authenticate-client'],
  before: ['verify-dpop-proof', 'validate-grant-type'],
});

export async function redeemAuthenticatedWagDraft02(
  deps: RedeemWagDraft02Dependencies,
  params: TokenRequestBody,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== WAG_DRAFT_02_GRANT_TYPE) return undefined;

  return redeemPresentedWagDraft02(deps, params);
}
