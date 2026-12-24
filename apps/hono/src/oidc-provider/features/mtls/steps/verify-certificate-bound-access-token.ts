import type { AccessTokenInfo } from '../../../core/index.js';
import { step } from '../../../endpoints/step.js';
import { readCertificateThumbprint, validateCertificateBoundAccessToken } from '../binding.js';
import { readClientCertificate, type MtlsRequestInput } from '../certificate.js';
import { userInfoEndpointErrorOf } from '../error-responses.js';

export const meta = step({
  id: 'verify-certificate-bound-access-token',
  endpoint: 'userinfo',
  feature: 'mtls',
  kind: 'validate',
  label: 'トークンを束縛した証明書と提示された証明書を照らし合わせる',
  spec: 'RFC 8705 §3',
  function: 'verifyCertificateBoundUserInfoAccess',
  consumes: ['tokenInfo', 'request'],
  produces: [],
  removable: false,
  after: ['resolve-access-token'],
  before: ['resolve-claims'],
});

export async function verifyCertificateBoundUserInfoAccess(tokenInfo: AccessTokenInfo, input: MtlsRequestInput): Promise<void> {
  const boundThumbprint = readCertificateThumbprint(tokenInfo);
  if (boundThumbprint === undefined) return;
  try {
    validateCertificateBoundAccessToken(boundThumbprint, await readClientCertificate(input));
  } catch (error) {
    throw userInfoEndpointErrorOf(error);
  }
}
