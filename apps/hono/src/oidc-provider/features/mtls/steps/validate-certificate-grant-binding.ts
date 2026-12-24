import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { step } from '../../../endpoints/step.js';
import { readCertificateThumbprint, validateCertificateBoundRefreshToken } from '../binding.js';
import { readClientCertificate, type MtlsRequestInput } from '../certificate.js';
import { tokenEndpointErrorOf } from '../error-responses.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'validate-certificate-grant-binding',
  endpoint: 'token',
  feature: 'mtls',
  kind: 'validate',
  label: 'リフレッシュトークンを束縛した証明書を確かめる',
  spec: 'RFC 8705 §4',
  function: 'validateCertificateGrantBinding',
  calls: ['refreshTokenStore.get'],
  consumes: ['request', 'params', 'authenticatedClientId'],
  produces: [],
  removable: false,
  after: ['authenticate-client'],
  before: ['bind-client-certificate', 'validate-grant-type'],
});

export async function validateCertificateGrantBinding(
  deps: Pick<ProviderDependencies, 'refreshTokenStore'>,
  input: MtlsRequestInput,
  params: TokenRequestBody,
  authenticatedClientId: string,
): Promise<void> {
  if (params.grant_type !== 'refresh_token' || typeof params.refresh_token !== 'string') return;
  const record = (await deps.refreshTokenStore.get(params.refresh_token)) ?? undefined;
  if (record === undefined || record.used || record.clientId !== authenticatedClientId) return;
  const boundThumbprint = readCertificateThumbprint(record);
  if (boundThumbprint === undefined) return;
  try {
    validateCertificateBoundRefreshToken(boundThumbprint, await readClientCertificate(input));
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}
