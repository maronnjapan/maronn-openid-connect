import {
  type TokenClientInfo,
  type SigningKey,
  buildAccessTokenAudience,
  buildAccessTokenPayload,
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
  type AccessTokenIssuer,
} from '../../../core/index.js';
import {
  IdJagError,
  JWT_BEARER_GRANT_TYPE,
  processIdJagRedemptionRequest,
  type IdJagAccessTokenInfo,
} from '@maronn-openid-connect/experimental/id-jag';
import {
  accessTokenClaimsOf,
  accessTokenRecordOf,
  tokenTypeOf,
  type TokenBinding,
} from '../../../token-binding.js';
import { type TokenRequestBody, TokenEndpointError } from '../../../endpoints/token/response.js';
import { respondToken } from '../../../endpoints/token/steps/respond.js';
import { resolveTrustedIdentityProviders } from '../config.js';
import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'dispatch-id-jag-redemption',
  endpoint: 'token',
  feature: 'id-jag',
  kind: 'dispatch',
  label: 'jwt-bearer グラントで ID-JAG を引き換える',
  spec: 'ID-JAG draft §4.4 / RFC 7523 §2.1',
  function: 'redeemIdJag',
  consumes: ['params', 'tokenClient', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: [],
  removable: false,
  before: ['validate-grant-type'],
});

export async function redeemIdJag(
  deps: Pick<ProviderDependencies, 'accessTokenStore' | 'config' | 'signingKeys'>,
  params: TokenRequestBody,
  tokenClient: TokenClientInfo,
  binding?: TokenBinding,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== JWT_BEARER_GRANT_TYPE) return undefined;

  try {
    const accessTokenStore = deps.accessTokenStore;
    const idJagRedemptionConfig = deps.config;
    const idJagIdentityProviders = await resolveTrustedIdentityProviders();

    const idJagGrant = await processIdJagRedemptionRequest({
      params,
      client: tokenClient,
      issuer: idJagRedemptionConfig.issuer,
      identityProviders: idJagIdentityProviders,
      configuredExpiresIn: idJagRedemptionConfig.accessTokenExpiresIn,
    });

    // [^id-jag.dispatch-id-jag-redemption.1]
    const idJagAccessTokenSigningKey: SigningKey = deps.signingKeys[0];
    const idJagTokenIssuer: AccessTokenIssuer =
      idJagRedemptionConfig.accessTokenFormat === 'opaque'
        ? createOpaqueAccessTokenIssuer()
        : createJwtAccessTokenIssuer();

    // [^id-jag.dispatch-id-jag-redemption.2]
    const idJagAudience = buildAccessTokenAudience({
      userInfoEndpoint: `${idJagRedemptionConfig.issuer}/userinfo`,
      requested: idJagGrant.requestedResources,
      issuer: idJagRedemptionConfig.issuer,
    });

    const idJagIssuedAt = Math.floor(Date.now() / 1000);
    const idJagAccessTokenPayload = buildAccessTokenPayload({
      issuer: idJagRedemptionConfig.issuer,
      subject: idJagGrant.subject,
      clientId: idJagGrant.clientId,
      scope: idJagGrant.scope,
      audience: idJagAudience,
      expiresIn: idJagGrant.expiresIn,
      issuedAt: idJagIssuedAt,
    });
    const idJagAccessToken = await idJagTokenIssuer.issue({
      payload: {
        ...idJagAccessTokenPayload,
        ...(idJagGrant.actor === undefined ? {} : { act: idJagGrant.actor }),
        ...accessTokenClaimsOf(binding),
      },
      privateKey: idJagAccessTokenSigningKey.privateKey,
      keyId: idJagAccessTokenSigningKey.keyId,
    });

    const idJagAccessTokenMetadata: IdJagAccessTokenInfo = {
      sub: idJagGrant.subject,
      clientId: idJagGrant.clientId,
      scope: idJagGrant.scope,
      expiresAt: idJagIssuedAt + idJagGrant.expiresIn,
      grantId: idJagAccessTokenPayload.jti,
      iat: idJagIssuedAt,
      nbf: idJagIssuedAt,
      audience: idJagAudience,
      issuer: idJagRedemptionConfig.issuer,
      jti: idJagAccessTokenPayload.jti,
      ...(idJagGrant.actor === undefined ? {} : { act: idJagGrant.actor }),
      ...accessTokenRecordOf(binding),
    };
    await accessTokenStore.set(idJagAccessToken, idJagAccessTokenMetadata);

    return respondToken({
      status: 200,
      body: {
        access_token: idJagAccessToken,
        token_type: tokenTypeOf(binding),
        expires_in: idJagGrant.expiresIn,
        scope: idJagGrant.scope.join(' '),
      },
    });
  } catch (error) {
    // [^id-jag.dispatch-id-jag-redemption.3]
    if (error instanceof IdJagError) {
      throw new TokenEndpointError({
        status: error.statusCode,
        body: { error: error.code, error_description: error.errorDescription },
      });
    }
    throw error;
  }
}
