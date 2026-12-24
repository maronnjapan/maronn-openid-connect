import {
  type AuthorizationCodeData,
  type AuthorizationCodeInfo,
  type ValidatedTokenRequest,
  TokenError,
  TokenErrorCode,
} from '../../../core/index.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'resolve-subject',
  endpoint: 'token',
  kind: 'resolve',
  label: 'サブジェクト、auth_time、nonce を取り出す',
  spec: 'OIDC Core 1.0 §12.2',
  function: 'resolveTokenSubject',
  consumes: ['validatedRequest'],
  produces: ['subject', 'authTime', 'nonce'],
  removable: false,
});

export async function resolveTokenSubject(
  deps: Pick<ProviderDependencies, 'authCodeStore'>,
  validatedRequest: ValidatedTokenRequest,
): Promise<{ subject: string; authTime: number | undefined; nonce: string | undefined }> {
  if (validatedRequest.grantType === 'authorization_code') {
    const authCodeStore = deps.authCodeStore;
    // [^token.resolve-subject.1]
    const authCode: (AuthorizationCodeInfo & Partial<Pick<AuthorizationCodeData, 'subject' | 'authTime'>>) | undefined =
      await authCodeStore.get(validatedRequest.code);
    if (!authCode?.subject || !authCode.authTime) {
      throw new TokenError(
        TokenErrorCode.InvalidGrant,
        'Authorization code missing required subject context',
      );
    }
    return { subject: authCode.subject, authTime: authCode.authTime, nonce: validatedRequest.nonce };
  }
  // [^token.resolve-subject.2]
  return { subject: validatedRequest.subject, authTime: validatedRequest.authTime, nonce: undefined };
}
