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
import {
  DEVICE_CODE_GRANT_TYPE,
  DeviceAuthorizationError,
  processDeviceCodeGrant,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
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
  id: 'dispatch-device-code',
  endpoint: 'token',
  feature: 'device-authorization-grant',
  kind: 'dispatch',
  label: 'device_code を引き換える',
  spec: 'RFC 8628 §3.4 / §3.5',
  function: 'redeemDeviceCode',
  consumes: ['params', 'tokenClient', 'authenticatedClientId', 'tokenBinding'],
  optional: ['tokenBinding'],
  produces: [],
  removable: false,
  before: ['validate-grant-type'],
});

export type RedeemDeviceCodeDependencies = Pick<
  ProviderDependencies,
  | 'tokenClientResolver'
  | 'accessTokenStore'
  | 'deviceAuthorizationStore'
  | 'config'
  | 'signingKeys'
  | 'idTokenSigningKeys'
  | 'acrResolver'
  | 'refreshTokenStore'
>;

export async function redeemDeviceCode(
  deps: RedeemDeviceCodeDependencies,
  params: TokenRequestBody,
  tokenClient: TokenClientInfo,
  authenticatedClientId: string,
  binding?: TokenBinding,
): Promise<EndpointResponse | undefined> {
  if (params.grant_type !== DEVICE_CODE_GRANT_TYPE) return undefined;

  try {
    const tokenClientResolver = deps.tokenClientResolver;
    const accessTokenStore = deps.accessTokenStore;
    const deviceStore = deps.deviceAuthorizationStore;

    // [^device-authorization-grant.dispatch-device-code.1]
    const deviceGrant = await processDeviceCodeGrant({
      params,
      client: tokenClient,
      store: deviceStore,
    });

    const deviceConfig = deps.config;
    // [^device-authorization-grant.dispatch-device-code.2]
    const deviceSigningKey: SigningKey = deps.signingKeys[0];
    const devicePrivateKey = deviceSigningKey.privateKey;
    const deviceKeyId = deviceSigningKey.keyId;
    // [^device-authorization-grant.dispatch-device-code.3]
    const deviceIdTokenSigningKeys = (deps.idTokenSigningKeys as SigningKey[] | undefined) ?? [];
    const deviceRegisteredClient = (await tokenClientResolver.findClient(
      authenticatedClientId,
    )) as RegisteredClient | null;
    const deviceRequestedIdTokenAlg = deviceRegisteredClient?.idTokenSignedResponseAlg;
    let deviceSelectedIdTokenKey: SigningKey;
    try {
      deviceSelectedIdTokenKey = selectSigningKeyByAlg(deviceIdTokenSigningKeys, deviceRequestedIdTokenAlg);
    } catch {
      throw new TokenEndpointError({
        status: 500,
        body: {
          error: 'server_error',
          error_description: `No ID Token signing key registered for alg "${deviceRequestedIdTokenAlg ?? 'RS256'}"`,
        },
      });
    }
    const deviceIdTokenPrivateKey = deviceSelectedIdTokenKey.privateKey;
    const deviceIdTokenKeyId = deviceSelectedIdTokenKey.keyId;
    const deviceIssuer: AccessTokenIssuer =
      deviceConfig.accessTokenFormat === 'opaque'
        ? createOpaqueAccessTokenIssuer()
        : createJwtAccessTokenIssuer();

    // [^device-authorization-grant.dispatch-device-code.4]
    const deviceAudience = buildAccessTokenAudience({
      userInfoEndpoint: `${deviceConfig.issuer}/userinfo`,
      issuer: deviceConfig.issuer,
    });

    const deviceIssuedAt = Math.floor(Date.now() / 1000);
    const deviceAccessTokenPayload = buildAccessTokenPayload({
      issuer: deviceConfig.issuer,
      subject: deviceGrant.subject,
      clientId: deviceGrant.clientId,
      scope: deviceGrant.scope,
      audience: deviceAudience,
      expiresIn: deviceConfig.accessTokenExpiresIn,
      issuedAt: deviceIssuedAt,
    });
    const deviceAccessToken = await deviceIssuer.issue({
      payload: { ...deviceAccessTokenPayload, ...accessTokenClaimsOf(binding) },
      privateKey: devicePrivateKey,
      keyId: deviceKeyId,
    });

    const deviceAcrResolver = deps.acrResolver as AcrResolver | undefined;
    const { acr: deviceAcr, amr: deviceAmr } = await resolveAcrAmr({
      subject: deviceGrant.subject,
      clientId: deviceGrant.clientId,
      loginAmr: deviceGrant.amr,
      acrResolver: deviceAcrResolver,
    });

    // [^device-authorization-grant.dispatch-device-code.5]
    let deviceIdToken: string | undefined;
    if (deviceGrant.scope.includes('openid')) {
      const deviceAtHash = await computeAtHash(deviceAccessToken, deviceIdTokenPrivateKey);
      const deviceIdTokenPayload = buildIdTokenPayload({
        issuer: deviceConfig.issuer,
        subject: deviceGrant.subject,
        clientId: deviceGrant.clientId,
        scope: deviceGrant.scope,
        expiresIn: deviceConfig.idTokenExpiresIn,
        issuedAt: deviceIssuedAt,
        atHash: deviceAtHash,
        authTime: deviceGrant.authTime,
        acr: deviceAcr,
        amr: deviceAmr,
      });
      deviceIdToken = await generateIdToken({
        payload: deviceIdTokenPayload,
        privateKey: deviceIdTokenPrivateKey,
        keyId: deviceIdTokenKeyId,
      });
    }

    await accessTokenStore.set(deviceAccessToken, {
      sub: deviceGrant.subject,
      clientId: deviceGrant.clientId,
      scope: deviceGrant.scope,
      expiresAt: deviceIssuedAt + deviceConfig.accessTokenExpiresIn,
      grantId: deviceGrant.grantId,
      iat: deviceIssuedAt,
      nbf: deviceIssuedAt,
      audience: deviceAudience,
      issuer: deviceConfig.issuer,
      jti: deviceAccessTokenPayload.jti,
      ...accessTokenRecordOf(binding),
    });

    // [^device-authorization-grant.dispatch-device-code.6]
    const deviceRefreshToken = deviceGrant.scope.includes('offline_access')
      ? generateRandomString(32)
      : undefined;
    if (deviceRefreshToken) {
      const deviceRefreshTokenStore = deps.refreshTokenStore;
      await deviceRefreshTokenStore.set(deviceRefreshToken, {
        subject: deviceGrant.subject,
        clientId: deviceGrant.clientId,
        scope: deviceGrant.scope,
        expiresAt: deviceIssuedAt + deviceConfig.refreshTokenAbsoluteLifetime,
        originalIssuedAt: deviceIssuedAt,
        used: false,
        grantId: deviceGrant.grantId,
        iat: deviceIssuedAt,
        issuer: deviceConfig.issuer,
        audience: deviceAudience,
        authTime: deviceGrant.authTime,
        nonce: undefined,
        acr: deviceAcr,
        amr: deviceAmr,
        azp: undefined,
        ...refreshTokenRecordOf(binding),
      });
    }

    return respondToken({
      status: 200,
      body: {
        access_token: deviceAccessToken,
        token_type: tokenTypeOf(binding),
        expires_in: deviceConfig.accessTokenExpiresIn,
        id_token: deviceIdToken,
        scope: deviceGrant.scope.join(' '),
        refresh_token: deviceRefreshToken,
      },
    });
  } catch (error) {
    // [^device-authorization-grant.dispatch-device-code.7]
    if (error instanceof DeviceAuthorizationError) {
      throw new TokenEndpointError({
        status: error.statusCode,
        body: { error: error.code, error_description: error.errorDescription },
      });
    }
    throw error;
  }
}
