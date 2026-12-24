import { isPublicTokenClient, type TokenClientInfo } from '../../../core/index.js';
import { DPOP_TOKEN_TYPE, type TokenBinding } from '../../../token-binding.js';
import { step } from '../../../endpoints/step.js';
import { buildDpopConfirmation, dpopBoundAccessTokensOf, requireDpopProofForClient, selectDpopRefreshTokenJkt } from '../binding.js';
import { tokenEndpointErrorOf } from '../error-responses.js';
import { readDpopProofHeader, verifyDpopRequestProof, type DpopProofInput } from '../proof.js';
import { authorizationServerNonceOf } from '../server-nonce.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'verify-dpop-proof',
  endpoint: 'token',
  feature: 'dpop',
  kind: 'validate',
  label: 'DPoP proof を検証し、トークンを束縛する鍵を決める',
  spec: 'RFC 9449 §4.3 / §5 / §5.2',
  function: 'verifyDpopTokenRequest',
  consumes: ['request', 'tokenClient', 'dpopNonceCheckedAt'],
  produces: ['dpopJkt', 'dpopTokenBinding'],
  removable: false,
  after: ['authenticate-client'],
  before: ['dispatch-id-jag-issuance', 'validate-grant-type'],
});

export async function verifyDpopTokenRequest(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret' | 'clientAssertionJtiStore'>,
  input: DpopProofInput,
  tokenClient: TokenClientInfo,
  dpopNonceCheckedAt: number | undefined,
): Promise<{ dpopJkt: string | undefined; dpopTokenBinding: TokenBinding | undefined }> {
  try {
    // [^dpop.verify-dpop-proof.1]
    const proof = readDpopProofHeader(input.dpop);

    // [^dpop.verify-dpop-proof.2]
    requireDpopProofForClient(dpopBoundAccessTokensOf(tokenClient), proof);
    if (proof === undefined) return { dpopJkt: undefined, dpopTokenBinding: undefined };

    const dpopJkt = await verifyDpopRequestProof(deps, proof, {
      method: input.method,
      path: '/token',
      nonceServer: authorizationServerNonceOf(deps.config),
      nonceCheckedAt: dpopNonceCheckedAt,
    });

    // [^dpop.verify-dpop-proof.3]
    const refreshTokenJkt = selectDpopRefreshTokenJkt(isPublicTokenClient(tokenClient), dpopJkt);
    return {
      dpopJkt,
      dpopTokenBinding: {
        cnf: buildDpopConfirmation(dpopJkt),
        tokenType: DPOP_TOKEN_TYPE,
        ...(refreshTokenJkt === undefined ? {} : { refreshTokenCnf: buildDpopConfirmation(refreshTokenJkt) }),
      },
    };
  } catch (error) {
    throw tokenEndpointErrorOf(error);
  }
}
