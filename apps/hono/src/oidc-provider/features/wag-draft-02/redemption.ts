import {
  buildAccessTokenPayload,
  createJwtAccessTokenIssuer,
  createOpaqueAccessTokenIssuer,
  type AccessTokenIssuer,
  type SigningKey,
} from '../../core/index.js';
import {
  WAG_DRAFT_02_GRANT_TYPE,
  WagDraft02Error,
  decodeWagDraft02Assertion,
  matchWagDraft02Registration,
  omitWagDraft02Nickname,
  parseWagDraft02Params,
  resolveWagDraft02ExpiresIn,
  resolveWagDraft02Resource,
  resolveWagDraft02Scope,
  validateWagDraft02Claims,
  validateWagDraft02Registrations,
  verifyWagDraft02Signature,
  wagDraft02AgentSubject,
  type DecodedWagDraft02Assertion,
  type ParsedWagDraft02Params,
} from '@maronn-openid-connect/experimental/wag-draft-02';
import type { ProviderDependencies } from '../../dependencies.js';
import type { EndpointResponse } from '../../endpoints/response.js';
import { type TokenRequestBody, TokenEndpointError } from '../../endpoints/token/response.js';
import { respondToken } from '../../endpoints/token/steps/respond.js';
import { features } from '../enabled.js';
import { resolveWagDraft02IssuerKeys, wagDraft02Config } from './config.js';
import { wagDraft02 } from './feature.js';

export type RedeemWagDraft02Dependencies = Pick<ProviderDependencies, 'accessTokenStore' | 'config' | 'signingKeys'>;

export async function redeemPresentedWagDraft02(
  deps: RedeemWagDraft02Dependencies,
  params: TokenRequestBody,
): Promise<EndpointResponse | undefined> {
  try {
    // [^wag-draft-02.redemption.1]
    const presented = readWagDraft02Request(params);
    if (presented === undefined) return undefined;
    const { wagRequest, assertion } = presented;

    const config = deps.config;

    // [^wag-draft-02.redemption.2]
    if (config.requireSenderConstrainedAccessTokens) {
      throw new WagDraft02Error(
        'invalid_request',
        'administrator',
        'this authorization server issues only sender-constrained access tokens, and the access token of a Workload Authorization Grant is a Bearer token',
      );
    }

    // [^wag-draft-02.redemption.3]
    validateWagDraft02Registrations(wagDraft02Config.registrations, {
      allowInsecureIssuers: wagDraft02Config.allowInsecureIssuers,
    });

    // [^wag-draft-02.redemption.4]
    const registration = matchWagDraft02Registration(wagDraft02Config.registrations, assertion.claims);

    // [^wag-draft-02.redemption.5]
    await verifyWagDraft02Signature({ assertion, jwks: await resolveWagDraft02IssuerKeys(registration) });

    // [^wag-draft-02.redemption.6]
    const claims = validateWagDraft02Claims({
      claims: assertion.claims,
      audiences: [config.issuer, `${config.issuer}/token`],
    });

    // [^wag-draft-02.redemption.7]
    const permissions = await registration.permissions(omitWagDraft02Nickname(claims));

    // [^wag-draft-02.redemption.8]
    const resource = resolveWagDraft02Resource({ requested: wagRequest.resource, permitted: permissions.resources });

    // [^wag-draft-02.redemption.9]
    const scope =
      resolveWagDraft02Scope({ requested: wagRequest.scope, asserted: claims.scope, permitted: permissions.scopes }) ?? [];

    // [^wag-draft-02.redemption.10]
    const agent = wagDraft02AgentSubject(registration, claims.sub);

    // [^wag-draft-02.redemption.11]
    const expiresIn = resolveWagDraft02ExpiresIn({
      accessTokenExpiresIn: config.accessTokenExpiresIn,
      assertionExpiresAt: claims.exp,
    });

    // [^wag-draft-02.redemption.12]
    const accessTokenIssuer: AccessTokenIssuer =
      config.accessTokenFormat === 'opaque' ? createOpaqueAccessTokenIssuer() : createJwtAccessTokenIssuer();
    // [^wag-draft-02.redemption.13]
    const signingKey: SigningKey = deps.signingKeys[0];

    // [^wag-draft-02.redemption.14]
    const audience = [resource];
    const issuedAt = Math.floor(Date.now() / 1000);
    const accessTokenPayload = buildAccessTokenPayload({
      issuer: config.issuer,
      subject: agent,
      clientId: agent,
      scope,
      audience,
      expiresIn,
      issuedAt,
    });
    const accessToken = await accessTokenIssuer.issue({
      payload: accessTokenPayload,
      privateKey: signingKey.privateKey,
      keyId: signingKey.keyId,
    });

    // [^wag-draft-02.redemption.15]
    await deps.accessTokenStore.set(accessToken, {
      sub: agent,
      clientId: agent,
      scope,
      expiresAt: issuedAt + expiresIn,
      iat: issuedAt,
      nbf: issuedAt,
      audience,
      issuer: config.issuer,
      jti: accessTokenPayload.jti,
    });

    // [^wag-draft-02.redemption.16]
    return respondToken({
      status: 200,
      body: {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: expiresIn,
        ...(scope.length > 0 ? { scope: scope.join(' ') } : {}),
      },
    });
  } catch (error) {
    // [^wag-draft-02.redemption.17]
    if (error instanceof WagDraft02Error) {
      const errorUri = wagDraft02Config.errorUris[error.actor];
      throw new TokenEndpointError({
        status: error.statusCode,
        body: {
          error: error.code,
          error_description: error.errorDescription,
          ...(errorUri === undefined ? {} : { error_uri: errorUri }),
        },
      });
    }
    throw error;
  }
}

function readWagDraft02Request(
  params: TokenRequestBody,
): { wagRequest: ParsedWagDraft02Params; assertion: DecodedWagDraft02Assertion } | undefined {
  try {
    const wagRequest = parseWagDraft02Params(params);
    return { wagRequest, assertion: decodeWagDraft02Assertion(wagRequest.assertion) };
  } catch (error) {
    const answeredByAnotherFeature = features.some(
      (feature) => feature.id !== wagDraft02.id && (feature.token?.grants ?? []).includes(WAG_DRAFT_02_GRANT_TYPE),
    );
    if (error instanceof WagDraft02Error && answeredByAnotherFeature) return undefined;
    throw error;
  }
}
