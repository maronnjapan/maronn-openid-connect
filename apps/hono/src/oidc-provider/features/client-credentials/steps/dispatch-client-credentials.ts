import {
  CLIENT_CREDENTIALS_GRANT_TYPE,
  TokenError,
  TokenErrorCode,
  buildAccessTokenAudience,
  buildAccessTokenPayload,
  buildClientCredentialsTokenResponse,
  buildValidatedClientCredentialsRequest,
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
  resolveClientCredentialsAudience,
  resolveClientCredentialsScope,
  validateClientCredentialsConfidentialClient,
  validateClientCredentialsGrantAllowed,
  type AccessTokenIssuer,
  type SigningKey,
  type TokenClientInfo,
} from '../../../core/index.js';
import {
  accessTokenClaimsOf,
  accessTokenRecordOf,
  tokenTypeOf,
  type TokenBinding,
} from '../../../token-binding.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { respondToken } from '../../../endpoints/token/steps/respond.js';
import { findUnsupportedScopes } from '../../../scopes.js';
import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'dispatch-client-credentials',
  endpoint: 'token',
  feature: 'client-credentials',
  kind: 'dispatch',
  label: 'client_credentials グラントに応答する',
  spec: 'RFC 6749 §4.4 / OAuth 2.1 §4.2',
  function: 'issueClientCredentialsToken',
  consumes: ['params', 'tokenClient', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: [],
  removable: false,
  before: ['validate-grant-type'],
});

export async function issueClientCredentialsToken(
  deps: Pick<ProviderDependencies, 'config' | 'accessTokenStore' | 'signingKeys'>,
  params: TokenRequestBody,
  tokenClient: TokenClientInfo,
  binding?: TokenBinding,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== CLIENT_CREDENTIALS_GRANT_TYPE) return undefined;

  const config = deps.config;
  const accessTokenStore = deps.accessTokenStore;

  // [^client-credentials.dispatch-client-credentials.1]
  validateClientCredentialsGrantAllowed(tokenClient);

  // [^client-credentials.dispatch-client-credentials.2]
  validateClientCredentialsConfidentialClient(tokenClient);

  // [^client-credentials.dispatch-client-credentials.3]
  const scope = resolveClientCredentialsScope(params.scope, tokenClient);

  // [^client-credentials.dispatch-client-credentials.4]
  const unsupportedScopes = findUnsupportedScopes(scope);
  if (unsupportedScopes.length > 0) {
    throw new TokenError(
      TokenErrorCode.InvalidScope,
      'Unsupported scope: ' + unsupportedScopes.join(' '),
    );
  }

  // [^client-credentials.dispatch-client-credentials.5]
  const requestedAudience = resolveClientCredentialsAudience(
    params.audience,
    config.clientCredentialsAllowedAudiences,
  );

  // [^client-credentials.dispatch-client-credentials.6]
  const validatedRequest = buildValidatedClientCredentialsRequest(
    tokenClient.clientId,
    scope,
    requestedAudience,
  );

  // [^client-credentials.dispatch-client-credentials.7]
  const audience = buildAccessTokenAudience({
    requested: validatedRequest.audience,
    issuer: config.issuer,
  });

  // [^client-credentials.dispatch-client-credentials.8]
  const accessTokenIssuer: AccessTokenIssuer =
    config.accessTokenFormat === 'opaque'
      ? createOpaqueAccessTokenIssuer()
      : createJwtAccessTokenIssuer();
  // [^client-credentials.dispatch-client-credentials.9]
  const signingKey: SigningKey = deps.signingKeys[0];

  // [^client-credentials.dispatch-client-credentials.10]
  const issuedAt = Math.floor(Date.now() / 1000);

  // [^client-credentials.dispatch-client-credentials.11]
  const accessTokenPayload = {
    ...buildAccessTokenPayload({
      issuer: config.issuer,
      subject: validatedRequest.subject,
      clientId: validatedRequest.clientId,
      scope: validatedRequest.scope,
      audience,
      expiresIn: config.accessTokenExpiresIn,
      issuedAt,
    }),
    ...accessTokenClaimsOf(binding),
  };
  const accessToken = await accessTokenIssuer.issue({
    payload: accessTokenPayload,
    privateKey: signingKey.privateKey,
    keyId: signingKey.keyId,
  });

  // [^client-credentials.dispatch-client-credentials.12]
  await accessTokenStore.set(accessToken, {
    sub: validatedRequest.subject,
    clientId: validatedRequest.clientId,
    scope: validatedRequest.scope,
    expiresAt: issuedAt + config.accessTokenExpiresIn,
    iat: issuedAt,
    nbf: issuedAt,
    audience,
    issuer: config.issuer,
    jti: accessTokenPayload.jti,
    ...accessTokenRecordOf(binding),
  });

  // [^client-credentials.dispatch-client-credentials.13]
  return respondToken({
    status: 200,
    body: {
      ...buildClientCredentialsTokenResponse({
        accessToken,
        expiresIn: config.accessTokenExpiresIn,
        scope: validatedRequest.scope,
      }),
      token_type: tokenTypeOf(binding),
    },
  });
}
