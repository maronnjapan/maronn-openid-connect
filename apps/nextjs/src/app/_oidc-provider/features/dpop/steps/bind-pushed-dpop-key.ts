import { step } from '../../../endpoints/step';
import { parseDpopJkt, resolvePushedDpopJkt } from '../binding';
import { parEndpointRejectionOf } from '../error-responses';
import { readDpopProofHeader, verifyDpopRequestProof, type DpopProofInput } from '../proof';
import { authorizationServerNonceOf } from '../server-nonce';
import type { ProviderDependencies } from '../../../dependencies';
import type { EndpointResponse } from '../../../endpoints/response';

export const meta = step({
  id: 'bind-pushed-dpop-key',
  endpoint: 'par',
  feature: 'dpop',
  kind: 'validate',
  label: 'プッシュした認可リクエストを DPoP の鍵に束縛する',
  spec: 'RFC 9449 §10.1',
  function: 'bindPushedDpopKey',
  consumes: ['request', 'pushedParams', 'dpopNonceCheckedAt'],
  produces: ['dpopBoundParams', 'dpopRejection'],
  removable: false,
  after: ['authenticate-client'],
  before: ['validate-request'],
});

export interface PushedDpopBinding {
  dpopBoundParams?: Record<string, string>;
  dpopRejection?: EndpointResponse;
}

export async function bindPushedDpopKey(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret' | 'clientAssertionJtiStore'>,
  input: DpopProofInput,
  pushedParams: Record<string, string>,
  dpopNonceCheckedAt: number | undefined,
): Promise<PushedDpopBinding> {
  try {
    const pushedJkt = parseDpopJkt(pushedParams.dpop_jkt);

    // [^dpop.bind-pushed-dpop-key.1]
    const proof = readDpopProofHeader(input.dpop);
    if (proof === undefined) return {};

    const proofJkt = await verifyDpopRequestProof(deps, proof, {
      method: input.method,
      path: '/par',
      nonceServer: authorizationServerNonceOf(deps.config),
      nonceCheckedAt: dpopNonceCheckedAt,
    });
    return { dpopBoundParams: { ...pushedParams, dpop_jkt: resolvePushedDpopJkt(pushedJkt, proofJkt) } };
  } catch (error) {
    const dpopRejection = parEndpointRejectionOf(error);
    if (dpopRejection === undefined) throw error;
    return { dpopRejection };
  }
}
