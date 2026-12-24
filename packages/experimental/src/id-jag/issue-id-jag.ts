import {
  IdTokenHintError,
  TokenError,
  generateRandomString,
  isPublicTokenClient,
  resolveRefreshToken,
  validateIdTokenHint,
  validateRefreshTokenClient,
  validateRefreshTokenExpiration,
  validateRefreshTokenSession,
  validateRefreshTokenUnused,
  type AuthenticationSessionResolver,
  type JwkSet,
  type RefreshTokenInfo,
  type RefreshTokenResolver,
  type SigningKey,
  type TokenClientInfo,
  type TokenRequestParams,
} from '../internal/index.js';
import {
  ACTOR_TOKEN_INVALID_DESCRIPTION,
  IdJagError,
  SUBJECT_TOKEN_INVALID_DESCRIPTION,
} from './errors.js';

export const TOKEN_EXCHANGE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:token-exchange';

export const ID_JAG_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:id-jag';

export const TOKEN_TYPE_ID_TOKEN = 'urn:ietf:params:oauth:token-type:id_token';

export const TOKEN_TYPE_REFRESH_TOKEN = 'urn:ietf:params:oauth:token-type:refresh_token';

export const TOKEN_TYPE_ACCESS_TOKEN = 'urn:ietf:params:oauth:token-type:access_token';

export const TOKEN_TYPE_JWT = 'urn:ietf:params:oauth:token-type:jwt';

export const TOKEN_TYPE_SAML1 = 'urn:ietf:params:oauth:token-type:saml1';

export const TOKEN_TYPE_SAML2 = 'urn:ietf:params:oauth:token-type:saml2';

export const ACTOR_TOKEN_TYPES_SUPPORTED = [
  TOKEN_TYPE_ACCESS_TOKEN,
  TOKEN_TYPE_REFRESH_TOKEN,
  TOKEN_TYPE_ID_TOKEN,
  TOKEN_TYPE_JWT,
  TOKEN_TYPE_SAML1,
  TOKEN_TYPE_SAML2,
] as const;

export const ID_JAG_JWT_TYP = 'oauth-id-jag+jwt';

export const ID_JAG_GRANT_PROFILE = 'urn:ietf:params:oauth:grant-profile:id-jag';

const ID_JAG_SIGNING_ALG = 'RS256';

const WEB_CRYPTO_ALGORITHM = 'RSASSA-PKCS1-v1_5';

export interface IdJagActor {
  sub: string;
  act?: IdJagActor;
}

export interface IdJagActorTokenResolverInput {
  actorToken: string;
  actorTokenType: string;
  clientId: string;
  issuer: string;
  jwks: JwkSet;
}

export type IdJagActorTokenResolver = (
  input: IdJagActorTokenResolverInput,
) => Promise<IdJagActor | null> | IdJagActor | null;

export interface ParsedIdJagIssuanceParams {
  subjectToken: string;
  subjectTokenType: typeof TOKEN_TYPE_ID_TOKEN | typeof TOKEN_TYPE_REFRESH_TOKEN;
  audience: string;
  scope?: string;
  resource?: string;
  actorToken?: string;
  actorTokenType?: string;
}

export interface IdJagIssuanceParseOptions {
  allowRefreshTokenSubjects?: boolean;
  allowActorTokens?: boolean;
}

export interface IdJagSubject {
  sub: string;
  authTime?: number;
  acr?: string;
  amr?: string[];
}

export interface IdJagClaims {
  iss: string;
  sub: string;
  aud: string;
  client_id: string;
  jti: string;
  exp: number;
  iat: number;
  scope?: string;
  resource?: string;
  auth_time?: number;
  acr?: string;
  amr?: string[];
  act?: IdJagActor;
}

export interface IdJagIssuanceResponse {
  access_token: string;
  issued_token_type: typeof ID_JAG_TOKEN_TYPE;
  token_type: 'N_A';
  expires_in: number;
  scope: string;
}

export interface IdJagIssuanceContext {
  params: Record<string, string>;
  client: TokenClientInfo;
  issuer: string;
  jwks: JwkSet;
  signingKey: SigningKey;
  allowedAudiences: string[];
  allowedScopes?: string[];
  lifetimeSeconds: number;
  refreshTokenResolver?: RefreshTokenResolver;
  authenticationSessionResolver?: AuthenticationSessionResolver;
  allowActorTokens?: boolean;
  actorTokenResolver?: IdJagActorTokenResolver;
  now?: Date;
}

export function matchesIdJagIssuanceRequest(params: Record<string, string>): boolean {
  return (
    params['grant_type'] === TOKEN_EXCHANGE_GRANT_TYPE &&
    optional(params['requested_token_type']) === ID_JAG_TOKEN_TYPE
  );
}

export function authorizeIdJagIssuanceClient(client: TokenClientInfo): void {
  // [^experimental.id-jag.issue-id-jag.1]
  const grantTypes = client.grantTypes ?? ['authorization_code'];
  if (!grantTypes.includes(TOKEN_EXCHANGE_GRANT_TYPE)) {
    throw new IdJagError(
      'unauthorized_client',
      'The client is not authorized to use the token-exchange grant type',
    );
  }
  if (isPublicTokenClient(client)) {
    throw new IdJagError(
      'unauthorized_client',
      'Public clients are not allowed to request an ID-JAG',
    );
  }
}

export function parseIdJagIssuanceParams(
  params: Record<string, string>,
  options: IdJagIssuanceParseOptions = {},
): ParsedIdJagIssuanceParams {
  const subjectToken = optional(params['subject_token']);
  if (subjectToken === undefined) {
    throw new IdJagError('invalid_request', 'subject_token is required');
  }

  const subjectTokenType = optional(params['subject_token_type']);
  if (subjectTokenType === undefined) {
    throw new IdJagError('invalid_request', 'subject_token_type is required');
  }
  // [^experimental.id-jag.issue-id-jag.2]
  const supportedSubjectTypes: string[] = [
    TOKEN_TYPE_ID_TOKEN,
    ...(options.allowRefreshTokenSubjects === true ? [TOKEN_TYPE_REFRESH_TOKEN] : []),
  ];
  if (!supportedSubjectTypes.includes(subjectTokenType)) {
    throw new IdJagError(
      'invalid_request',
      `Unsupported subject_token_type for ID-JAG issuance. Only ${supportedSubjectTypes.join(' or ')} is supported.`,
    );
  }

  // [^experimental.id-jag.issue-id-jag.3]
  const audience = optional(params['audience']);
  if (audience === undefined) {
    throw new IdJagError('invalid_request', 'audience is required');
  }

  const resource = optional(params['resource']);
  if (resource !== undefined && !isAbsoluteUriWithoutFragment(resource)) {
    // [^experimental.id-jag.issue-id-jag.4]
    throw new IdJagError(
      'invalid_request',
      'resource must be an absolute URI without a fragment component',
    );
  }

  const actorToken = optional(params['actor_token']);
  const actorTokenType = optional(params['actor_token_type']);
  if (options.allowActorTokens !== true) {
    // [^experimental.id-jag.issue-id-jag.5]
    if (actorToken !== undefined || actorTokenType !== undefined) {
      throw new IdJagError(
        'invalid_request',
        'actor_token is not supported for ID-JAG issuance',
      );
    }
  } else {
    // [^experimental.id-jag.issue-id-jag.6]
    if (actorToken !== undefined && actorTokenType === undefined) {
      throw new IdJagError(
        'invalid_request',
        'actor_token_type is required when actor_token is present',
      );
    }
    if (actorToken === undefined && actorTokenType !== undefined) {
      throw new IdJagError(
        'invalid_request',
        'actor_token_type must not be present without actor_token',
      );
    }
    // [^experimental.id-jag.issue-id-jag.7]
    if (
      actorTokenType !== undefined &&
      !(ACTOR_TOKEN_TYPES_SUPPORTED as readonly string[]).includes(actorTokenType)
    ) {
      throw new IdJagError(
        'invalid_request',
        `Unsupported actor_token_type for ID-JAG issuance. Supported values are ${ACTOR_TOKEN_TYPES_SUPPORTED.join(', ')}.`,
      );
    }
  }

  // [^experimental.id-jag.issue-id-jag.8]
  if (optional(params['authorization_details']) !== undefined) {
    throw new IdJagError(
      'invalid_request',
      'authorization_details is not supported for ID-JAG issuance',
    );
  }

  return {
    subjectToken,
    subjectTokenType: subjectTokenType as ParsedIdJagIssuanceParams['subjectTokenType'],
    audience,
    scope: optional(params['scope']),
    resource,
    ...(actorToken === undefined
      ? {}
      : { actorToken, actorTokenType: actorTokenType as string }),
  };
}

export async function resolveIdJagSubject(options: {
  subjectToken: string;
  issuer: string;
  clientId: string;
  jwks: JwkSet;
}): Promise<IdJagSubject> {
  let payload: { sub: string; [key: string]: unknown };
  try {
    payload = await validateIdTokenHint(options.subjectToken, {
      expectedIss: options.issuer,
      expectedAud: options.clientId,
      jwks: options.jwks,
    });
  } catch (error) {
    if (error instanceof IdTokenHintError) {
      throw new IdJagError('invalid_request', SUBJECT_TOKEN_INVALID_DESCRIPTION);
    }
    throw error;
  }

  // [^experimental.id-jag.issue-id-jag.9]
  const authTime = typeof payload['auth_time'] === 'number' ? payload['auth_time'] : undefined;
  const acr = typeof payload['acr'] === 'string' ? payload['acr'] : undefined;
  const amr =
    Array.isArray(payload['amr']) && payload['amr'].every((v) => typeof v === 'string')
      ? (payload['amr'] as string[])
      : undefined;

  return {
    sub: payload.sub,
    ...(authTime === undefined ? {} : { authTime }),
    ...(acr === undefined ? {} : { acr }),
    ...(amr === undefined ? {} : { amr }),
  };
}

export async function resolveIdJagSubjectFromRefreshToken(options: {
  refreshToken: string;
  clientId: string;
  refreshTokenResolver: RefreshTokenResolver;
  authenticationSessionResolver?: AuthenticationSessionResolver;
  now?: Date;
}): Promise<IdJagSubject> {
  let info: RefreshTokenInfo;
  try {
    const resolved = await resolveRefreshToken(
      {
        grant_type: 'refresh_token',
        refresh_token: options.refreshToken,
      } as TokenRequestParams,
      options.refreshTokenResolver,
    );
    info = resolved.refreshTokenInfo;

    // [^experimental.id-jag.issue-id-jag.10]
    await validateRefreshTokenUnused(info, options.refreshTokenResolver);
    validateRefreshTokenClient(info, options.clientId);
    validateRefreshTokenExpiration(
      info,
      Math.floor((options.now ?? new Date()).getTime() / 1000),
    );
    // [^experimental.id-jag.issue-id-jag.11]
    await validateRefreshTokenSession(info, options.authenticationSessionResolver);
  } catch (error) {
    if (isTokenError(error)) {
      throw invalidSubjectToken();
    }
    throw error;
  }

  if (!info.scope.includes('openid')) {
    throw invalidSubjectToken();
  }

  return {
    sub: info.subject,
    authTime: info.authTime,
    ...(info.acr === undefined ? {} : { acr: info.acr }),
    ...(info.amr === undefined ? {} : { amr: info.amr }),
  };
}

export async function resolveIdJagActor(options: {
  actorToken: string;
  issuer: string;
  clientId: string;
  jwks: JwkSet;
}): Promise<IdJagActor> {
  let payload: { sub: string; [key: string]: unknown };
  try {
    payload = await validateIdTokenHint(options.actorToken, {
      expectedIss: options.issuer,
      expectedAud: options.clientId,
      jwks: options.jwks,
    });
  } catch (error) {
    if (error instanceof IdTokenHintError) {
      throw new IdJagError('invalid_request', ACTOR_TOKEN_INVALID_DESCRIPTION);
    }
    throw error;
  }
  return { sub: payload.sub };
}

export async function resolveIdJagActorToken(options: {
  actorToken: string;
  actorTokenType: string;
  clientId: string;
  issuer: string;
  jwks: JwkSet;
  resolver?: IdJagActorTokenResolver;
}): Promise<IdJagActor> {
  if (options.resolver === undefined) {
    throw new IdJagError('invalid_request', ACTOR_TOKEN_INVALID_DESCRIPTION);
  }
  const resolved = await options.resolver({
    actorToken: options.actorToken,
    actorTokenType: options.actorTokenType,
    clientId: options.clientId,
    issuer: options.issuer,
    jwks: options.jwks,
  });
  if (resolved === null) {
    throw new IdJagError('invalid_request', ACTOR_TOKEN_INVALID_DESCRIPTION);
  }
  const actor = copyActorChain(resolved);
  if (actor === undefined) {
    throw new Error(
      'The actorTokenResolver returned a malformed actor: sub must be a non-empty string at every level of the act chain',
    );
  }
  return actor;
}

function copyActorChain(value: unknown): IdJagActor | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  const sub = record['sub'];
  if (typeof sub !== 'string' || sub.length === 0) {
    return undefined;
  }
  if (record['act'] === undefined) {
    return { sub };
  }
  const act = copyActorChain(record['act']);
  return act === undefined ? undefined : { sub, act };
}

export function validateIdJagAudience(options: {
  audience: string;
  issuer: string;
  allowedAudiences: string[];
}): void {
  if (options.audience === options.issuer) {
    // [^experimental.id-jag.issue-id-jag.12]
    throw new IdJagError(
      'invalid_target',
      'The requested audience must belong to a different trust domain than this authorization server',
    );
  }
  if (!options.allowedAudiences.includes(options.audience)) {
    throw new IdJagError(
      'invalid_target',
      'The requested audience is not allowed for ID-JAG issuance',
    );
  }
}

export function validateIdJagScope(
  requestedScope: string | undefined,
  allowedScopes: string[] | undefined,
): string[] {
  const requested = splitScope(requestedScope);
  if (allowedScopes === undefined) {
    return requested;
  }
  for (const value of requested) {
    if (!allowedScopes.includes(value)) {
      throw new IdJagError(
        'invalid_scope',
        'The requested scope exceeds the scopes allowed for ID-JAG issuance',
      );
    }
  }
  return requested;
}

export function buildIdJagClaims(options: {
  issuer: string;
  subject: IdJagSubject;
  audience: string;
  clientId: string;
  scope: string[];
  resource?: string;
  actor?: IdJagActor;
  lifetimeSeconds: number;
  now?: Date;
}): IdJagClaims {
  if (!Number.isInteger(options.lifetimeSeconds) || options.lifetimeSeconds <= 0) {
    throw new RangeError(
      `lifetimeSeconds must be a positive integer, received ${options.lifetimeSeconds}`,
    );
  }
  const issuedAt = Math.floor((options.now ?? new Date()).getTime() / 1000);
  return {
    iss: options.issuer,
    sub: options.subject.sub,
    aud: options.audience,
    client_id: options.clientId,
    jti: generateRandomString(32),
    exp: issuedAt + options.lifetimeSeconds,
    iat: issuedAt,
    ...(options.scope.length === 0 ? {} : { scope: options.scope.join(' ') }),
    ...(options.resource === undefined ? {} : { resource: options.resource }),
    ...(options.subject.authTime === undefined ? {} : { auth_time: options.subject.authTime }),
    ...(options.subject.acr === undefined ? {} : { acr: options.subject.acr }),
    ...(options.subject.amr === undefined ? {} : { amr: options.subject.amr }),
    ...(options.actor === undefined ? {} : { act: options.actor }),
  };
}

export async function createIdJagJwt(options: {
  claims: IdJagClaims;
  signingKey: SigningKey;
}): Promise<string> {
  const encodedHeader = base64UrlFromJson({
    alg: ID_JAG_SIGNING_ALG,
    typ: ID_JAG_JWT_TYP,
    kid: options.signingKey.keyId,
  });
  const encodedPayload = base64UrlFromJson(options.claims as unknown as Record<string, unknown>);
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signature = await crypto.subtle.sign(
    WEB_CRYPTO_ALGORITHM,
    options.signingKey.privateKey,
    new TextEncoder().encode(signingInput),
  );

  return `${signingInput}.${base64UrlFromBytes(new Uint8Array(signature))}`;
}

export function buildIdJagIssuanceResponse(options: {
  idJag: string;
  expiresIn: number;
  scope: string[];
}): IdJagIssuanceResponse {
  return {
    access_token: options.idJag,
    issued_token_type: ID_JAG_TOKEN_TYPE,
    token_type: 'N_A',
    expires_in: options.expiresIn,
    scope: options.scope.join(' '),
  };
}

export async function processIdJagIssuanceRequest(
  context: IdJagIssuanceContext,
): Promise<IdJagIssuanceResponse> {
  // [^experimental.id-jag.issue-id-jag.13]
  authorizeIdJagIssuanceClient(context.client);

  const parsed = parseIdJagIssuanceParams(context.params, {
    allowRefreshTokenSubjects: context.refreshTokenResolver !== undefined,
    allowActorTokens: context.allowActorTokens === true,
  });

  const subject =
    parsed.subjectTokenType === TOKEN_TYPE_REFRESH_TOKEN
      ? await resolveIdJagSubjectFromRefreshToken({
          refreshToken: parsed.subjectToken,
          clientId: context.client.clientId,
          refreshTokenResolver: context.refreshTokenResolver as RefreshTokenResolver,
          ...(context.authenticationSessionResolver === undefined
            ? {}
            : { authenticationSessionResolver: context.authenticationSessionResolver }),
          ...(context.now === undefined ? {} : { now: context.now }),
        })
      : await resolveIdJagSubject({
          subjectToken: parsed.subjectToken,
          issuer: context.issuer,
          clientId: context.client.clientId,
          jwks: context.jwks,
        });

  // [^experimental.id-jag.issue-id-jag.14]
  const actor =
    parsed.actorToken === undefined
      ? undefined
      : await resolveIdJagActorToken({
          actorToken: parsed.actorToken,
          actorTokenType: parsed.actorTokenType as string,
          clientId: context.client.clientId,
          issuer: context.issuer,
          jwks: context.jwks,
          ...(context.actorTokenResolver === undefined
            ? {}
            : { resolver: context.actorTokenResolver }),
        });

  validateIdJagAudience({
    audience: parsed.audience,
    issuer: context.issuer,
    allowedAudiences: context.allowedAudiences,
  });

  const scope = validateIdJagScope(parsed.scope, context.allowedScopes);

  const claims = buildIdJagClaims({
    issuer: context.issuer,
    subject,
    audience: parsed.audience,
    clientId: context.client.clientId,
    scope,
    ...(parsed.resource === undefined ? {} : { resource: parsed.resource }),
    ...(actor === undefined ? {} : { actor }),
    lifetimeSeconds: context.lifetimeSeconds,
    ...(context.now === undefined ? {} : { now: context.now }),
  });

  const idJag = await createIdJagJwt({
    claims,
    signingKey: context.signingKey,
  });

  return buildIdJagIssuanceResponse({
    idJag,
    expiresIn: context.lifetimeSeconds,
    scope,
  });
}

function optional(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function invalidSubjectToken(): IdJagError {
  return new IdJagError('invalid_request', SUBJECT_TOKEN_INVALID_DESCRIPTION);
}

function isTokenError(error: unknown): boolean {
  return error instanceof TokenError || (error instanceof Error && error.name === 'TokenError');
}

function splitScope(scope: string | undefined): string[] {
  if (scope === undefined) return [];
  return [...new Set(scope.split(/\s+/).filter((value) => value.length > 0))];
}

function isAbsoluteUriWithoutFragment(value: string): boolean {
  if (value.includes('#')) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return parsed.protocol.length > 0;
}

function base64UrlFromBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlFromJson(value: Record<string, unknown>): string {
  return base64UrlFromBytes(new TextEncoder().encode(JSON.stringify(value)));
}
