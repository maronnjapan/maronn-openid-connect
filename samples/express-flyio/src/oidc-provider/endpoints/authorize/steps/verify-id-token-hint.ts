import {
  type AuthTransaction,
  validateIdTokenHint,
  IdTokenHintError,
} from '../../../core/index.js';
import { idTokenHintJwks } from '../../../id-token-hint-jwks.js';
import { type AuthorizationOutcome, buildErrorResponse } from '../outcome.js';
import type { AuthorizationResponseMode } from '../response-mode.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'verify-id-token-hint',
  endpoint: 'authorize',
  kind: 'validate',
  label: 'id_token_hint を検証する',
  spec: 'OIDC Core 1.0 §3.1.2.1',
  function: 'verifyIdTokenHint',
  consumes: ['transactionId', 'transaction', 'issuer', 'responseMode'],
  optional: ['responseMode'],
  produces: ['verifiedHintSubject'],
  removable: true,
  fallback: true,
});

export async function verifyIdTokenHint(
  deps: Pick<ProviderDependencies, 'transactionStore' | 'jwksProvider' | 'idTokenSigningKeys'>,
  transactionId: string,
  transaction: AuthTransaction,
  issuer: string,
  responseMode: AuthorizationResponseMode | undefined,
): Promise<{ verifiedHintSubject: string | undefined } | AuthorizationOutcome> {
  if (transaction.idTokenHint === undefined) return { verifiedHintSubject: undefined };
  const transactionStore = deps.transactionStore;
  try {
    const jwks = await idTokenHintJwks(deps);
    const verified = await validateIdTokenHint(transaction.idTokenHint, {
      expectedIss: issuer,
      expectedAud: transaction.clientId,
      jwks,
    });
    return { verifiedHintSubject: verified.sub };
  } catch (hintError) {
    await transactionStore.delete('auth_txn:' + transactionId);
    const code = hintError instanceof IdTokenHintError ? hintError.error : 'login_required';
    return {
      kind: 'authorization_response',
      response: await buildErrorResponse(responseMode, transaction.redirectUri, code, transaction.state, hintError instanceof Error && hintError.message ? hintError.message : 'id_token_hint verification failed', issuer),
    };
  }
}
