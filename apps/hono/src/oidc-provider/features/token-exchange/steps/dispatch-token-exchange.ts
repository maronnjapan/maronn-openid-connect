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
  TOKEN_EXCHANGE_GRANT_TYPE,
  TokenExchangeError,
  buildTokenExchangeResponse,
  processTokenExchangeRequest,
  type ExchangedAccessTokenInfo,
} from '@maronn-openid-connect/experimental/token-exchange';
import {
  accessTokenClaimsOf,
  accessTokenRecordOf,
  tokenTypeOf,
  type TokenBinding,
} from '../../../token-binding.js';
import { type TokenRequestBody, TokenEndpointError } from '../../../endpoints/token/response.js';
import { respondToken } from '../../../endpoints/token/steps/respond.js';
import { tokenExchangeConfig } from '../config.js';
import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'dispatch-token-exchange',
  endpoint: 'token',
  feature: 'token-exchange',
  kind: 'dispatch',
  label: 'トークン交換',
  spec: 'RFC 8693 §2.1',
  function: 'exchangeToken',
  consumes: ['params', 'tokenClient', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: [],
  removable: false,
  before: ['validate-grant-type'],
});

export async function exchangeToken(
  deps: Pick<ProviderDependencies, 'accessTokenResolver' | 'accessTokenStore' | 'config' | 'signingKeys'>,
  params: TokenRequestBody,
  tokenClient: TokenClientInfo,
  binding?: TokenBinding,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== TOKEN_EXCHANGE_GRANT_TYPE) return undefined;

  try {
    const accessTokenResolver = deps.accessTokenResolver;
    const accessTokenStore = deps.accessTokenStore;
    const exchangeConfig = deps.config;
    // [^token-exchange.dispatch-token-exchange.1]
    const exchangeSigningKey: SigningKey = deps.signingKeys[0];
    const exchangeIssuer: AccessTokenIssuer =
      exchangeConfig.accessTokenFormat === 'opaque'
        ? createOpaqueAccessTokenIssuer()
        : createJwtAccessTokenIssuer();

    // [^token-exchange.dispatch-token-exchange.2]
    const grant = await processTokenExchangeRequest({
      params,
      client: tokenClient,
      accessTokenResolver,
      allowedTargets: tokenExchangeConfig.allowedTargets,
      configuredExpiresIn: exchangeConfig.accessTokenExpiresIn,
    });

    // [^token-exchange.dispatch-token-exchange.3]
    const exchangeAudience = buildAccessTokenAudience({
      userInfoEndpoint: `${exchangeConfig.issuer}/userinfo`,
      requested: grant.requestedAudience,
      issuer: exchangeConfig.issuer,
    });

    const exchangeIssuedAt = Math.floor(Date.now() / 1000);
    const exchangePayload = buildAccessTokenPayload({
      issuer: exchangeConfig.issuer,
      subject: grant.subject,
      clientId: grant.clientId,
      scope: grant.scope,
      audience: exchangeAudience,
      expiresIn: grant.expiresIn,
      issuedAt: exchangeIssuedAt,
    });
    const exchangedToken = await exchangeIssuer.issue({
      payload: {
        ...exchangePayload,
        ...(grant.actor === undefined ? {} : { act: grant.actor }),
        ...accessTokenClaimsOf(binding),
      },
      privateKey: exchangeSigningKey.privateKey,
      keyId: exchangeSigningKey.keyId,
    });

    const exchangeMetadata: ExchangedAccessTokenInfo = {
      sub: grant.subject,
      clientId: grant.clientId,
      scope: grant.scope,
      expiresAt: exchangeIssuedAt + grant.expiresIn,
      grantId: grant.grantId,
      iat: exchangeIssuedAt,
      nbf: exchangeIssuedAt,
      audience: exchangeAudience,
      issuer: exchangeConfig.issuer,
      jti: exchangePayload.jti,
      ...(grant.actor === undefined ? {} : { act: grant.actor }),
      ...accessTokenRecordOf(binding),
    };
    await accessTokenStore.set(exchangedToken, exchangeMetadata);

    // [^token-exchange.dispatch-token-exchange.4]
    return respondToken({
      status: 200,
      body: {
        ...buildTokenExchangeResponse({
          accessToken: exchangedToken,
          expiresIn: grant.expiresIn,
          scope: grant.scope,
        }),
        token_type: tokenTypeOf(binding),
      },
    });
  } catch (error) {
    // [^token-exchange.dispatch-token-exchange.5]
    if (error instanceof TokenExchangeError) {
      throw new TokenEndpointError({
        status: error.statusCode,
        body: { error: error.code, error_description: error.errorDescription },
      });
    }
    throw error;
  }
}
