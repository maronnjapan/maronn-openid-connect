import { WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
import type { EndpointResponse } from '../../../endpoints/response.js';
import { step } from '../../../endpoints/step.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { redeemPresentedWagDraft02, type RedeemWagDraft02Dependencies } from '../redemption.js';

export const meta = step({
  id: 'dispatch-wag-draft-02',
  endpoint: 'token',
  feature: 'wag-draft-02',
  kind: 'dispatch',
  label: 'jwt-bearer グラントで Workload Authorization Grant を引き換える',
  spec: 'WAG draft-02 §5 / §6.1 / RFC 7523 §2.1',
  function: 'redeemWagDraft02',
  consumes: ['params', 'authorization'],
  produces: [],
  removable: false,
  before: ['authenticate-client'],
});

export async function redeemWagDraft02(
  deps: RedeemWagDraft02Dependencies,
  params: TokenRequestBody,
  authorization: string,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== WAG_DRAFT_02_GRANT_TYPE) return undefined;

  // [^wag-draft-02.dispatch-wag-draft-02.1]
  if (presentsClientCredentials(params, authorization)) return undefined;

  return redeemPresentedWagDraft02(deps, params);
}

function presentsClientCredentials(params: TokenRequestBody, authorization: string): boolean {
  return /^basic(\s|$)/i.test(authorization) || Boolean(params.client_secret) || Boolean(params.client_assertion);
}
