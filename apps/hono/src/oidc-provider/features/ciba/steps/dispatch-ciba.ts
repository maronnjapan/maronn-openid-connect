import {
  type TokenClientInfo,
  selectSigningKeyByAlg,
  type SigningKey,
  buildAccessTokenAudience,
  buildAccessTokenPayload,
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
  type AccessTokenIssuer,
  buildIdTokenPayload,
  computeAtHash,
  generateIdToken,
  resolveAcrAmr,
  generateRandomString,
  type AcrResolver,
} from '../../../core/index.js';
import type { RegisteredClient } from '../../../config.js';
import { CIBA_GRANT_TYPE } from '../request-store.js';
import { CibaGrantError } from '../errors.js';
import { processCibaGrant } from '../ciba-grant.js';
import {
  accessTokenClaimsOf,
  accessTokenRecordOf,
  refreshTokenRecordOf,
  tokenTypeOf,
  type TokenBinding,
} from '../../../token-binding.js';
import { type TokenRequestBody, TokenEndpointError } from '../../../endpoints/token/response.js';
import { respondToken } from '../../../endpoints/token/steps/respond.js';
import { step } from '../../../endpoints/step.js';
import type { EndpointResponse } from '../../../endpoints/response.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'dispatch-ciba',
  endpoint: 'token',
  feature: 'ciba',
  kind: 'dispatch',
  label: 'auth_req_id を引き換える（CIBA）',
  spec: 'CIBA Core 1.0 §10.1 / §11',
  function: 'redeemCibaRequest',
  consumes: ['params', 'tokenClient', 'authenticatedClientId', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: [],
  removable: false,
  before: ['validate-grant-type'],
});

export type RedeemCibaRequestDependencies = Pick<
  ProviderDependencies,
  | 'tokenClientResolver'
  | 'accessTokenStore'
  | 'cibaAuthenticationRequestStore'
  | 'config'
  | 'signingKeys'
  | 'idTokenSigningKeys'
  | 'acrResolver'
  | 'refreshTokenStore'
>;

export async function redeemCibaRequest(
  deps: RedeemCibaRequestDependencies,
  params: TokenRequestBody,
  tokenClient: TokenClientInfo,
  authenticatedClientId: string,
  binding?: TokenBinding,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== CIBA_GRANT_TYPE) return undefined;

  try {
    const tokenClientResolver = deps.tokenClientResolver;
    const accessTokenStore = deps.accessTokenStore;
    const cibaStore = deps.cibaAuthenticationRequestStore;

    // [^ciba.dispatch-ciba.1]
    const cibaGrant = await processCibaGrant({
      params,
      client: tokenClient,
      store: cibaStore,
    });

    const cibaConfig = deps.config;
    // [^ciba.dispatch-ciba.2]
    const cibaSigningKey: SigningKey = deps.signingKeys[0];
    const cibaPrivateKey = cibaSigningKey.privateKey;
    const cibaKeyId = cibaSigningKey.keyId;
    // [^ciba.dispatch-ciba.3]
    const cibaIdTokenSigningKeys = (deps.idTokenSigningKeys as SigningKey[] | undefined) ?? [];
    const cibaRegisteredClient = (await tokenClientResolver.findClient(
      authenticatedClientId,
    )) as RegisteredClient | null;
    const cibaRequestedIdTokenAlg = cibaRegisteredClient?.idTokenSignedResponseAlg;
    let cibaSelectedIdTokenKey: SigningKey;
    try {
      cibaSelectedIdTokenKey = selectSigningKeyByAlg(cibaIdTokenSigningKeys, cibaRequestedIdTokenAlg);
    } catch {
      throw new TokenEndpointError({
        status: 500,
        body: {
          error: 'server_error',
          error_description: `No ID Token signing key registered for alg "${cibaRequestedIdTokenAlg ?? 'RS256'}"`,
        },
      });
    }
    const cibaIdTokenPrivateKey = cibaSelectedIdTokenKey.privateKey;
    const cibaIdTokenKeyId = cibaSelectedIdTokenKey.keyId;
    const cibaIssuer: AccessTokenIssuer =
      cibaConfig.accessTokenFormat === 'opaque'
        ? createOpaqueAccessTokenIssuer()
        : createJwtAccessTokenIssuer();

    // [^ciba.dispatch-ciba.4]
    const cibaAudience = buildAccessTokenAudience({
      userInfoEndpoint: `${cibaConfig.issuer}/userinfo`,
      issuer: cibaConfig.issuer,
    });

    const cibaIssuedAt = Math.floor(Date.now() / 1000);
    const cibaAccessTokenPayload = buildAccessTokenPayload({
      issuer: cibaConfig.issuer,
      subject: cibaGrant.subject,
      clientId: cibaGrant.clientId,
      scope: cibaGrant.scope,
      audience: cibaAudience,
      expiresIn: cibaConfig.accessTokenExpiresIn,
      issuedAt: cibaIssuedAt,
    });
    const cibaAccessToken = await cibaIssuer.issue({
      payload: { ...cibaAccessTokenPayload, ...accessTokenClaimsOf(binding) },
      privateKey: cibaPrivateKey,
      keyId: cibaKeyId,
    });

    // [^ciba.dispatch-ciba.5]
    const cibaAtHash = await computeAtHash(cibaAccessToken, cibaIdTokenPrivateKey);
    const cibaAcrResolver = deps.acrResolver as AcrResolver | undefined;
    const { acr: cibaAcr, amr: cibaAmr } = await resolveAcrAmr({
      subject: cibaGrant.subject,
      clientId: cibaGrant.clientId,
      loginAmr: cibaGrant.amr,
      acrResolver: cibaAcrResolver,
    });
    const cibaIdTokenPayload = buildIdTokenPayload({
      issuer: cibaConfig.issuer,
      subject: cibaGrant.subject,
      clientId: cibaGrant.clientId,
      scope: cibaGrant.scope,
      expiresIn: cibaConfig.idTokenExpiresIn,
      issuedAt: cibaIssuedAt,
      atHash: cibaAtHash,
      authTime: cibaGrant.authTime,
      acr: cibaAcr,
      amr: cibaAmr,
    });
    const cibaIdToken = await generateIdToken({
      payload: cibaIdTokenPayload,
      privateKey: cibaIdTokenPrivateKey,
      keyId: cibaIdTokenKeyId,
    });

    await accessTokenStore.set(cibaAccessToken, {
      sub: cibaGrant.subject,
      clientId: cibaGrant.clientId,
      scope: cibaGrant.scope,
      expiresAt: cibaIssuedAt + cibaConfig.accessTokenExpiresIn,
      grantId: cibaGrant.grantId,
      iat: cibaIssuedAt,
      nbf: cibaIssuedAt,
      audience: cibaAudience,
      issuer: cibaConfig.issuer,
      jti: cibaAccessTokenPayload.jti,
      ...accessTokenRecordOf(binding),
    });

    // [^ciba.dispatch-ciba.6]
    const cibaRefreshToken = cibaGrant.scope.includes('offline_access')
      ? generateRandomString(32)
      : undefined;
    if (cibaRefreshToken) {
      const cibaRefreshTokenStore = deps.refreshTokenStore;
      await cibaRefreshTokenStore.set(cibaRefreshToken, {
        subject: cibaGrant.subject,
        clientId: cibaGrant.clientId,
        scope: cibaGrant.scope,
        expiresAt: cibaIssuedAt + cibaConfig.refreshTokenAbsoluteLifetime,
        originalIssuedAt: cibaIssuedAt,
        used: false,
        grantId: cibaGrant.grantId,
        iat: cibaIssuedAt,
        issuer: cibaConfig.issuer,
        audience: cibaAudience,
        authTime: cibaGrant.authTime,
        nonce: undefined,
        acr: cibaAcr,
        amr: cibaAmr,
        azp: undefined,
        ...refreshTokenRecordOf(binding),
      });
    }

    return respondToken({
      status: 200,
      body: {
        access_token: cibaAccessToken,
        token_type: tokenTypeOf(binding),
        expires_in: cibaConfig.accessTokenExpiresIn,
        id_token: cibaIdToken,
        scope: cibaGrant.scope.join(' '),
        refresh_token: cibaRefreshToken,
      },
    });
  } catch (error) {
    // [^ciba.dispatch-ciba.7]
    if (error instanceof CibaGrantError) {
      throw new TokenEndpointError({
        status: error.statusCode,
        body: { error: error.code, error_description: error.errorDescription },
      });
    }
    throw error;
  }
}
