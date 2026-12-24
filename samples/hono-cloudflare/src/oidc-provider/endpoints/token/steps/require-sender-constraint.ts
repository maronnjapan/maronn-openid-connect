import { TokenError, TokenErrorCode } from '../../../core/index.js';
import type { TokenBinding } from '../../../token-binding.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'require-sender-constraint',
  endpoint: 'token',
  kind: 'validate',
  label: '送信者制約のないトークンの発行を断る',
  spec: 'FAPI 2.0 Security Profile §5.3.2.1 / RFC 6749 §5.2',
  function: 'requireSenderConstraint',
  consumes: ['certificateTokenBinding', 'dpopTokenBinding'],
  optional: ['certificateTokenBinding', 'dpopTokenBinding'],
  produces: ['tokenBinding'],
  removable: false,
  after: ['authenticate-client', 'bind-client-certificate', 'verify-dpop-proof'],
  before: [
    'dispatch-client-credentials',
    'dispatch-id-jag-redemption',
    'dispatch-token-exchange',
    'dispatch-device-code',
    'dispatch-ciba',
    'validate-grant-type',
  ],
});

export function requireSenderConstraint(
  deps: Pick<ProviderDependencies, 'config'>,
  tokenBinding: TokenBinding | undefined,
): TokenBinding | undefined {
  if (deps.config.requireSenderConstrainedAccessTokens && tokenBinding === undefined) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'This authorization server issues only sender-constrained access tokens: send a DPoP proof or use a client certificate',
    );
  }
  return tokenBinding;
}
