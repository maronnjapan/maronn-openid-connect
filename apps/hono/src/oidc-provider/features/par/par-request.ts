import {
  parseRequestObject,
  RequestObjectError,
  type ParseRequestObjectOptions,
  AuthorizationError,
  AuthorizationErrorCode,
  TokenError,
  TokenErrorCode,
  extractClientCredentials,
  generateRandomString,
  parseClaimsRequestParameter,
  rejectUnsupportedRequestParams,
  resolveAuthenticatedTokenClient,
  resolveAuthorizationRedirectUri,
  resolveClientForAuthorization,
  resolveMaxAge,
  sanitizeErrorDescription,
  validateAuthorizationCodePkce,
  validateAuthorizationScope,
  validateClientAuthMethod,
  validateDisplayParameter,
  validatePromptParameter,
  validateRegisteredRedirectUris,
  validateResponseType,
  type AuthorizationRequestParams,
  type ClientResolver,
  type MutualTlsClientAuthentication,
  type PresentedClientCredentials,
  type TokenClientInfo,
  type TokenClientResolver,
} from '../../core/index.js';
import { PAR_REQUEST_URI_PREFIX } from './store-contract.js';
import type {
  PushedAuthorizationRecord,
  PushedAuthorizationRequestStore,
} from './store-contract.js';

export type ParErrorCode =
  | 'invalid_request_object'
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_scope'
  | 'unauthorized_client'
  | 'unsupported_response_type';

export class ParError extends Error {
  readonly code: ParErrorCode;
  readonly errorDescription: string;

  constructor(code: ParErrorCode, errorDescription: string) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'ParError';
    this.code = code;
    this.errorDescription = sanitized;
  }

  get statusCode(): 400 | 401 {
    return this.code === 'invalid_client' ? 401 : 400;
  }

  get wwwAuthenticate(): string | undefined {
    return this.code === 'invalid_client' ? 'Basic realm="Client Authentication"' : undefined;
  }
}

export interface PushedAuthorizationResponse {
  requestUri: string;
  expiresIn: number;
}

export interface PushedAuthorizationValidationOptions {
  allowNonPkceAuthorizationCodeFlow?: boolean;
  maxClaimsParameterLength?: number;
  requireOpenIdScope?: boolean;
}

export interface PushedAuthorizationRequestContext {
  params: Record<string, string>;
  authorizationHeader: string;
  mutualTls?: MutualTlsClientAuthentication | undefined;
  clientResolver: ClientResolver & TokenClientResolver;
  verifyClientCredential: (client: TokenClientInfo, presented: PresentedClientCredentials) => Promise<void>;
  store: PushedAuthorizationRequestStore;
  validationOptions: PushedAuthorizationValidationOptions;
  expiresInSeconds?: number;
  now?: Date;
}

const MIN_EXPIRES_IN_SECONDS = 5;
const MAX_EXPIRES_IN_SECONDS = 600;
const DEFAULT_EXPIRES_IN_SECONDS = 60;

const REFERENCE_VALUE_BYTE_LENGTH = 32;

export function assertParExpiresInSeconds(seconds: number): void {
  const isValid =
    Number.isInteger(seconds) &&
    seconds >= MIN_EXPIRES_IN_SECONDS &&
    seconds <= MAX_EXPIRES_IN_SECONDS;
  if (!isValid) {
    throw new RangeError(
      `expiresInSeconds must be an integer between ${MIN_EXPIRES_IN_SECONDS} and ${MAX_EXPIRES_IN_SECONDS} (RFC 9126 §2.2), received ${seconds}`,
    );
  }
}

export function rejectForbiddenParParams(params: Record<string, string>): void {
  if (params['request_uri'] !== undefined) {
    throw new ParError(
      'invalid_request',
      'request_uri MUST NOT be included in a pushed authorization request',
    );
  }
  if (params['request'] !== undefined) {
    throw new ParError(
      'invalid_request',
      'The request parameter (Request Object) is not supported by this pushed authorization request endpoint',
    );
  }
}

export async function resolveParClient(context: {
  params: Record<string, string>;
  authorizationHeader: string;
  clientResolver: TokenClientResolver;
  mutualTls?: MutualTlsClientAuthentication | undefined;
}): Promise<{ client: TokenClientInfo; presented: PresentedClientCredentials }> {
  const { params } = context;
  try {
    const presented = extractClientCredentials({
      params: {
        client_id: params['client_id'],
        client_secret: params['client_secret'],
        client_assertion_type: params['client_assertion_type'],
        client_assertion: params['client_assertion'],
      },
      authorizationHeader: context.authorizationHeader,
      mutualTls: context.mutualTls,
    });
    const client = await resolveAuthenticatedTokenClient(presented.clientId, context.clientResolver);
    validateClientAuthMethod(client, presented);
    return { client, presented };
  } catch (error) {
    throw toParError(error);
  }
}

export async function validatePushedAuthorizationParams(
  params: Record<string, string>,
  clientResolver: ClientResolver,
  options: PushedAuthorizationValidationOptions = {},
): Promise<void> {
  const request = params as unknown as AuthorizationRequestParams;
  try {
    const client = await resolveClientForAuthorization(request, clientResolver);
    validateRegisteredRedirectUris(client.redirectUris);
    const redirectUri = resolveAuthorizationRedirectUri(request, client);
    const state = request.state;
    rejectUnsupportedRequestParams(request, redirectUri, state, {
      requestParameterSupported: false,
    });
    validateResponseType(request, client, redirectUri, state);
    validateAuthorizationScope(request, request, redirectUri, state, {
      requireOpenIdScope: options.requireOpenIdScope,
    });
    validateAuthorizationCodePkce(request, client, redirectUri, state, {
      allowNonPkceAuthorizationCodeFlow: options.allowNonPkceAuthorizationCodeFlow,
    });
    validatePromptParameter(request, redirectUri, state);
    validateDisplayParameter(request, redirectUri, state);
    resolveMaxAge(request, client, redirectUri, state);
    parseClaimsRequestParameter(request, redirectUri, state, options.maxClaimsParameterLength);
  } catch (error) {
    throw toParError(error);
  }
}

const CLIENT_AUTHENTICATION_PARAMS = ['client_secret', 'client_assertion', 'client_assertion_type'];

export async function createPushedAuthorizationRecord(options: {
  clientId: string;
  params: Record<string, string>;
  store: PushedAuthorizationRequestStore;
  expiresInSeconds?: number;
  now?: Date;
}): Promise<PushedAuthorizationRecord> {
  const expiresInSeconds = options.expiresInSeconds ?? DEFAULT_EXPIRES_IN_SECONDS;
  assertParExpiresInSeconds(expiresInSeconds);

  const storedParams: Record<string, string> = { ...options.params, client_id: options.clientId };
  for (const name of CLIENT_AUTHENTICATION_PARAMS) {
    delete storedParams[name];
  }

  const createdAt = options.now ?? new Date();
  const record: PushedAuthorizationRecord = {
    requestUri: PAR_REQUEST_URI_PREFIX + generateRandomString(REFERENCE_VALUE_BYTE_LENGTH),
    clientId: options.clientId,
    params: storedParams,
    createdAt,
    expiresAt: new Date(createdAt.getTime() + expiresInSeconds * 1000),
  };
  await options.store.save(record);
  return record;
}

export function buildPushedAuthorizationResponse(
  record: PushedAuthorizationRecord,
): PushedAuthorizationResponse {
  return {
    requestUri: record.requestUri,
    expiresIn: Math.round((record.expiresAt.getTime() - record.createdAt.getTime()) / 1000),
  };
}

export async function handlePushedAuthorizationRequest(
  context: PushedAuthorizationRequestContext,
): Promise<PushedAuthorizationResponse> {
  rejectForbiddenParParams(context.params);

  const { client, presented } = await resolveParClient({
    params: context.params,
    authorizationHeader: context.authorizationHeader,
    clientResolver: context.clientResolver,
    mutualTls: context.mutualTls,
  });
  try {
    await context.verifyClientCredential(client, presented);
  } catch (error) {
    throw toParError(error);
  }
  const clientId = presented.clientId;

  // [^par.par-request.1]
  const params = { ...context.params, client_id: clientId };
  await validatePushedAuthorizationParams(params, context.clientResolver, context.validationOptions);

  const record = await createPushedAuthorizationRecord({
    clientId,
    params,
    store: context.store,
    expiresInSeconds: context.expiresInSeconds,
    now: context.now,
  });

  return buildPushedAuthorizationResponse(record);
}

export function toParError(error: unknown): unknown {
  if (error instanceof ParError) return error;
  if (error instanceof TokenError) return new ParError(toParErrorCodeFromToken(error.error), error.errorDescription);
  if (error instanceof AuthorizationError) {
    return new ParError(toParErrorCodeFromAuthorization(error.error), error.errorDescription);
  }
  return error;
}

function toParErrorCodeFromToken(code: TokenErrorCode): ParErrorCode {
  switch (code) {
    case TokenErrorCode.InvalidClient:
      return 'invalid_client';
    case TokenErrorCode.UnauthorizedClient:
      return 'unauthorized_client';
    case TokenErrorCode.InvalidScope:
      return 'invalid_scope';
    default:
      return 'invalid_request';
  }
}

function toParErrorCodeFromAuthorization(code: AuthorizationErrorCode): ParErrorCode {
  switch (code) {
    case AuthorizationErrorCode.InvalidScope:
      return 'invalid_scope';
    case AuthorizationErrorCode.UnauthorizedClient:
      return 'unauthorized_client';
    case AuthorizationErrorCode.UnsupportedResponseType:
      return 'unsupported_response_type';
    default:
      // [^par.par-request.2]
      return 'invalid_request';
  }
}

export async function resolvePushedRequestObject(
  params: Record<string, string>,
  options: Pick<ParseRequestObjectOptions, 'loadJwks' | 'supportedSigningAlgs' | 'requiredSigningAlg'> & {
    issuer: string;
    clientId: string;
    now?: number;
  },
): Promise<Record<string, string>> {
  const invalid = new ParError('invalid_request_object', 'Invalid signed authorization request');
  if (params.request === undefined) throw new ParError('invalid_request', 'A signed request is required');
  if (Object.keys(params).some(key => !['request', 'client_id'].includes(key))) throw invalid;
  let claims: Record<string, unknown>;
  try {
    claims = await parseRequestObject(params.request, { ...options, allowUnsigned: false });
  } catch (error) {
    if (error instanceof RequestObjectError) throw invalid;
    throw error;
  }
  const { iss, aud, exp, nbf, iat } = claims;
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (iss !== options.clientId || claims.client_id !== options.clientId) throw invalid;
  if (aud !== options.issuer && !(Array.isArray(aud) && aud.every(v => typeof v === 'string') && aud.includes(options.issuer))) throw invalid;
  if (typeof nbf !== 'number' || nbf < now - 3600 || nbf > now + 10) throw invalid;
  if (typeof exp !== 'number' || exp <= now || exp <= nbf || exp > nbf + 3600) throw invalid;
  if (iat !== undefined && (typeof iat !== 'number' || !Number.isFinite(iat) || iat > now + 10)) throw invalid;
  const fields: Record<string, string> = Object.create(null);
  for (const [name, value] of Object.entries(claims)) {
    if (['iss', 'aud', 'exp', 'nbf', 'iat', 'jti'].includes(name)) continue;
    if (['request', 'request_uri', ...CLIENT_AUTHENTICATION_PARAMS].includes(name)) throw invalid;
    if (name === 'claims' && value && typeof value === 'object') fields[name] = JSON.stringify(value);
    else if (name === 'max_age' && typeof value === 'number') fields[name] = String(value);
    else if (typeof value === 'string') fields[name] = value;
    else throw invalid;
  }
  return fields;
}
