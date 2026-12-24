import { step } from '../../../endpoints/step.js';
import { tokenEndpointErrorOf } from '../error-responses.js';
import { authorizationServerNonceOf, requireDpopNonce } from '../server-nonce.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import type { ResponseHeaders } from '../../../endpoints/response.js';
import type { DpopProofInput } from '../proof.js';

export const meta = step({
  id: 'require-dpop-nonce',
  endpoint: 'token',
  feature: 'dpop',
  kind: 'validate',
  label: 'DPoP proof に認可サーバーの nonce を求め、次の nonce を渡す',
  spec: 'RFC 9449 §8 / §8.2 / §11.3',
  function: 'requireTokenDpopNonce',
  consumes: ['request', 'responseHeaders'],
  produces: ['dpopNonceCheckedAt'],
  removable: false,
  after: ['parse-request'],
  before: ['authenticate-client'],
});

export async function requireTokenDpopNonce(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret'>,
  input: Pick<DpopProofInput, 'dpop'>,
  responseHeaders: ResponseHeaders,
): Promise<number | undefined> {
  const server = authorizationServerNonceOf(deps.config);
  if (server === undefined) return undefined;
  try {
    return await requireDpopNonce(deps, input, server, responseHeaders);
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}
