import type { MutualTlsClientAuthentication } from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import type { MtlsRequestInput } from '../certificate.js';
import { authenticateMtlsClient, type AuthenticateMtlsClientDependencies } from '../client-auth.js';

export const meta = step({
  id: 'authenticate-mtls-revocation-client',
  endpoint: 'revocation',
  feature: 'mtls',
  kind: 'decide',
  label: 'クライアント証明書でクライアントを認証する',
  spec: 'RFC 8705 §2 / §2.1 / §2.2',
  function: 'authenticateMtlsRevocationClient',
  consumes: ['request', 'params'],
  produces: ['mutualTls'],
  removable: false,
  after: ['parse-request'],
  before: ['authenticate-client'],
});

export async function authenticateMtlsRevocationClient(
  deps: AuthenticateMtlsClientDependencies,
  input: MtlsRequestInput,
  params: Readonly<Record<string, string | undefined>>,
): Promise<MutualTlsClientAuthentication | undefined> {
  return authenticateMtlsClient(deps, input, params['client_id']);
}
