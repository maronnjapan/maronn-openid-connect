import type { ValidatedTokenRequest } from '../../../core/index.js';
import { tokenTypeOf, type TokenBinding } from '../../../token-binding.js';
import type { TokenEndpointResponse } from '../response.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'build-token-response',
  endpoint: 'token',
  kind: 'transform',
  label: 'トークンレスポンスのボディを組み立てる',
  spec: 'OIDC Core 1.0 §3.1.3.3 / RFC 6749 §5.1',
  function: 'buildTokenResponse',
  consumes: ['accessToken', 'idToken', 'refreshToken', 'validatedRequest', 'tokenBinding'],
  optional: ['refreshToken', 'tokenBinding'],
  produces: ['tokenResponse'],
  removable: false,
});

export function buildTokenResponse(
  deps: Pick<ProviderDependencies, 'config'>,
  input: {
    accessToken: string;
    idToken: string | undefined;
    refreshToken?: string;
    validatedRequest: ValidatedTokenRequest;
    binding?: TokenBinding;
  },
): TokenEndpointResponse {
  const { accessToken, idToken, refreshToken, validatedRequest, binding } = input;
  const config = deps.config;
  return {
    status: 200,
    body: {
      access_token: accessToken,
      token_type: tokenTypeOf(binding),
      expires_in: config.accessTokenExpiresIn,
      id_token: idToken,
      scope: validatedRequest.scope.join(' '),
      refresh_token: refreshToken,
    },
  };
}
