import type { ValidatedTokenRequest } from '../../../core/index.js';
import { accessTokenRecordOf, type TokenBinding } from '../../../token-binding.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'persist-access-token',
  endpoint: 'token',
  kind: 'persist',
  label: 'アクセストークンのレコードを保存する',
  spec: 'RFC 7662 §2.2 / OIDC Core 1.0 §5.5 / RFC 9470 §6.2',
  function: 'persistAccessToken',
  consumes: ['accessToken', 'accessTokenPayload', 'subject', 'validatedRequest', 'issuedAt', 'audience', 'acr', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: [],
  removable: false,
});

export async function persistAccessToken(
  deps: Pick<ProviderDependencies, 'accessTokenStore' | 'config'>,
  input: {
    accessToken: string;
    accessTokenPayload: { jti?: string };
    subject: string;
    validatedRequest: ValidatedTokenRequest;
    issuedAt: number;
    audience: string[];
    acr: string | undefined;
    binding?: TokenBinding;
  },
): Promise<void> {
  const { accessToken, accessTokenPayload, subject, validatedRequest, issuedAt, audience, acr, binding } = input;
  const accessTokenStore = deps.accessTokenStore;
  const config = deps.config;

  await accessTokenStore.set(accessToken, {
    sub: subject,
    clientId: validatedRequest.clientId,
    scope: validatedRequest.scope,
    expiresAt: issuedAt + config.accessTokenExpiresIn,
    grantId: validatedRequest.grantId,
    iat: issuedAt,
    nbf: issuedAt,
    audience,
    issuer: config.issuer,
    jti: accessTokenPayload.jti,
    claims: validatedRequest.grantType === 'authorization_code' ? validatedRequest.claims : undefined,
    acr,
    ...accessTokenRecordOf(binding),
  });
}
