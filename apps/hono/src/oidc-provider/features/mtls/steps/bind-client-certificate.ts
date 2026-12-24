import { isPublicTokenClient, type TokenClientInfo } from '../../../core/index.js';
import { BEARER_TOKEN_TYPE, type TokenBinding } from '../../../token-binding.js';
import { step } from '../../../endpoints/step.js';
import {
  buildCertificateConfirmation,
  rejectDpopProofOfCertificateBoundClient,
  requireClientCertificate,
  selectCertificateRefreshTokenConfirmation,
  tlsClientCertificateBoundAccessTokensOf,
} from '../binding.js';
import { readClientCertificate, type MtlsRequestInput } from '../certificate.js';
import { tokenEndpointErrorOf } from '../error-responses.js';

export const meta = step({
  id: 'bind-client-certificate',
  endpoint: 'token',
  feature: 'mtls',
  kind: 'validate',
  label: 'クライアント証明書を確かめ、トークンを束縛する証明書を決める',
  spec: 'RFC 8705 §3 / §3.1 / §3.4 / §4',
  function: 'bindClientCertificate',
  consumes: ['request', 'tokenClient'],
  produces: ['certificateTokenBinding'],
  removable: false,
  after: ['authenticate-client'],
  before: ['verify-dpop-proof', 'dispatch-client-credentials', 'dispatch-id-jag-issuance', 'validate-grant-type'],
});

export async function bindClientCertificate(
  input: MtlsRequestInput,
  tokenClient: TokenClientInfo,
): Promise<TokenBinding | undefined> {
  // [^mtls.bind-client-certificate.1]
  if (!tlsClientCertificateBoundAccessTokensOf(tokenClient)) return undefined;
  try {
    rejectDpopProofOfCertificateBoundClient(input.dpop);
    const certificate = requireClientCertificate(await readClientCertificate(input));
    const cnf = buildCertificateConfirmation(certificate.x5tS256);

    // [^mtls.bind-client-certificate.2]
    const refreshTokenCnf = selectCertificateRefreshTokenConfirmation(isPublicTokenClient(tokenClient), cnf);
    return {
      cnf,
      tokenType: BEARER_TOKEN_TYPE,
      ...(refreshTokenCnf === undefined ? {} : { refreshTokenCnf }),
    };
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}
