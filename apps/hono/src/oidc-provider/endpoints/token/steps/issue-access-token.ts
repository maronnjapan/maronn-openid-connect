import {
  type SigningKey,
  buildAccessTokenAudience,
  buildAccessTokenPayload,
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
  type AccessTokenIssuer,
  type ValidatedTokenRequest,
} from '../../../core/index.js';
import { accessTokenClaimsOf, type TokenBinding } from '../../../token-binding.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'issue-access-token',
  endpoint: 'token',
  kind: 'issue',
  label: 'アクセストークンを発行する',
  spec: 'RFC 9068 §2.2 / §2.2.1 / §3',
  function: 'issueAccessToken',
  consumes: ['signingKey', 'subject', 'validatedRequest', 'acr', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: ['issuedAt', 'accessToken', 'accessTokenPayload', 'audience'],
  removable: false,
});

export async function issueAccessToken(
  deps: Pick<ProviderDependencies, 'config'>,
  input: {
    signingKey: SigningKey;
    subject: string;
    validatedRequest: ValidatedTokenRequest;
    acr: string | undefined;
    binding?: TokenBinding;
  },
): Promise<{ issuedAt: number; accessToken: string; accessTokenPayload: { jti?: string }; audience: string[] }> {
  const { signingKey, subject, validatedRequest, acr, binding } = input;
  const config = deps.config;

  // [^token.issue-access-token.5]
  const issuedAt = Math.floor(Date.now() / 1000);

  // [^token.issue-access-token.1]
  const accessTokenIssuer: AccessTokenIssuer =
    config.accessTokenFormat === 'opaque'
      ? createOpaqueAccessTokenIssuer()
      : createJwtAccessTokenIssuer();

  // [^token.issue-access-token.2]
  const audience = buildAccessTokenAudience({
    userInfoEndpoint: `${config.issuer}/userinfo`,
    requested: validatedRequest.audience,
    issuer: config.issuer,
  });

  // [^token.issue-access-token.3]
  const accessTokenPayload = {
    ...buildAccessTokenPayload({
      issuer: config.issuer,
      subject,
      clientId: validatedRequest.clientId,
      scope: validatedRequest.scope,
      audience,
      expiresIn: config.accessTokenExpiresIn,
      issuedAt,
      acr,
    }),
    ...accessTokenClaimsOf(binding),
  };

  // [^token.issue-access-token.4]
  const accessToken = await accessTokenIssuer.issue({
    payload: accessTokenPayload,
    privateKey: signingKey.privateKey,
    keyId: signingKey.keyId,
  });

  return { issuedAt, accessToken, accessTokenPayload, audience };
}
