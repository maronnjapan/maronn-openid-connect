import { AuthorizationError } from '../../../core/index.js';
import { type AuthorizationOutcome, buildErrorResponse } from '../outcome.js';
import type { AuthorizationResponseMode } from '../response-mode.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'respond-error',
  endpoint: 'authorize',
  kind: 'respond',
  label: '失敗をリダイレクトか OP 上のエラーに振り分ける',
  spec: 'OIDC Core 1.0 §3.1.2.6 / §3.1.2.2',
  function: 'authorizationErrorOutcome',
  consumes: ['responseMode'],
  optional: ['responseMode'],
  produces: [],
  removable: false,
});

export async function authorizationErrorOutcome(
  deps: Pick<ProviderDependencies, 'config'>,
  error: unknown,
  responseMode: AuthorizationResponseMode | undefined,
): Promise<AuthorizationOutcome> {
  if (error instanceof AuthorizationError) {
    if (error.redirectUri) {
      return {
        kind: 'authorization_response',
        response: await buildErrorResponse(
          responseMode ?? (error as AuthorizationError & { responseMode?: AuthorizationResponseMode }).responseMode,
          error.redirectUri,
          error.error,
          error.state,
          error.errorDescription,
          deps.config.issuer,
        ),
      };
    }
    // [^authorize.respond-error.1]
    return { kind: 'error', error: error.error, errorDescription: error.errorDescription };
  }
  return { kind: 'server_error' };
}
