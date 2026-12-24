import { step } from '../../../endpoints/step.js';
import { parEndpointRejectionOf } from '../error-responses.js';
import { authorizationServerNonceOf, requireDpopNonce } from '../server-nonce.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { EndpointResponse, ResponseHeaders } from '../../../endpoints/response.js';
import type { DpopProofInput } from '../proof.js';

export const meta = step({
  id: 'require-pushed-dpop-nonce',
  endpoint: 'par',
  feature: 'dpop',
  kind: 'validate',
  label: 'プッシュする DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す',
  spec: 'RFC 9449 §8 / §8.2 / §11.3',
  function: 'requirePushedDpopNonce',
  consumes: ['request', 'responseHeaders'],
  produces: ['dpopNonceRejection', 'dpopNonceCheckedAt'],
  removable: false,
  after: ['parse-request'],
  before: ['authenticate-client'],
});

export async function requirePushedDpopNonce(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret'>,
  input: Pick<DpopProofInput, 'dpop'>,
  responseHeaders: ResponseHeaders,
): Promise<{ dpopNonceRejection?: EndpointResponse; dpopNonceCheckedAt?: number }> {
  const server = authorizationServerNonceOf(deps.config);
  if (server === undefined) return {};
  try {
    return { dpopNonceCheckedAt: await requireDpopNonce(deps, input, server, responseHeaders) };
  } catch (error) {
    const dpopNonceRejection = parEndpointRejectionOf(error);
    if (dpopNonceRejection === undefined) throw error;
    return { dpopNonceRejection };
  }
}
