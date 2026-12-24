import { parseAcrValues } from './acr';
import { clientAllowsRefreshTokenGrant } from './client-grant-types';
import { sanitizeErrorDescription } from './error-utils';
import { isLoopbackHostname } from './loopback';
import { parseRequestObject, RequestObjectError } from './request-object';
import {
  normalizeResponseType,
  responseTypeIncludes,
  type AuthorizationResponseType,
} from './response-type';
import { findUnregisteredClientScopes, parseScope } from './scope';
import type { JwkSet } from './jwks';
import type { ClaimsParameter, ClaimRequestValue } from './userinfo';

export const SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS = [
  'RS256',
  'RS384',
  'RS512',
  'ES256',
  'ES384',
  'ES512',
] as const;

export enum AuthorizationErrorCode {
  InvalidRequest = 'invalid_request',
  UnauthorizedClient = 'unauthorized_client',
  AccessDenied = 'access_denied',
  UnsupportedResponseType = 'unsupported_response_type',
  InvalidScope = 'invalid_scope',
  ServerError = 'server_error',
  TemporarilyUnavailable = 'temporarily_unavailable',
  InteractionRequired = 'interaction_required',
  LoginRequired = 'login_required',
  AccountSelectionRequired = 'account_selection_required',
  ConsentRequired = 'consent_required',
  InvalidRequestUri = 'invalid_request_uri',
  InvalidRequestObject = 'invalid_request_object',
  RequestNotSupported = 'request_not_supported',
  RequestUriNotSupported = 'request_uri_not_supported',
  RegistrationNotSupported = 'registration_not_supported',
}

export interface AuthorizationRequestParams {
  response_type?: string;
  client_id: string;
  redirect_uri?: string;
  scope?: string;
  state?: string;
  nonce?: string;
  prompt?: string;
  display?: string;
  max_age?: string;
  ui_locales?: string;
  claims_locales?: string;
  acr_values?: string;
  login_hint?: string;
  id_token_hint?: string;
  response_mode?: string;
  request?: string;
  request_uri?: string;
  registration?: string;
  audience?: string;
  claims?: string;
  code_challenge?: string;
  code_challenge_method?: string;
}

export interface ClientInfo {
  clientId: string;
  redirectUris: string[];
  clientType?: 'confidential' | 'public';
  responseTypes?: string[];
  grantTypes?: string[];
  scope?: string[];
  defaultMaxAge?: number;
}

export interface ClientResolver {
  findClient(clientId: string): Promise<ClientInfo | null>;
}

export type OfflineAccessGrantedCallback = (
  request: AuthorizationRequestParams,
  context: { promptValues: string[]; client: ClientInfo },
) => boolean | Promise<boolean>;

export function defaultIsOfflineAccessGranted(
  _request: Parameters<OfflineAccessGrantedCallback>[0],
  { promptValues, client }: Parameters<OfflineAccessGrantedCallback>[1],
): ReturnType<OfflineAccessGrantedCallback> {
  return promptValues.includes('consent') && clientAllowsRefreshTokenGrant(client);
}

export const DEFAULT_MAX_CLAIMS_PARAMETER_LENGTH = 16384;

export interface ValidatedAuthorizationRequest {
  responseType: AuthorizationResponseType;
  clientId: string;
  redirectUri: string;
  redirectUriExplicit: boolean;
  scope: string[];
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  state?: string;
  nonce?: string;
  prompt?: string[];
  display?: string;
  maxAge?: number;
  uiLocales?: string;
  claimsLocales?: string;
  acrValues?: string;
  loginHint?: string;
  idTokenHint?: string;
  audience?: string[];
  claims?: ClaimsParameter;
}

export class AuthorizationError extends Error {
  public readonly error: AuthorizationErrorCode;
  public readonly errorDescription: string;
  public readonly redirectUri?: string;
  public readonly state?: string;

  constructor(
    error: AuthorizationErrorCode,
    errorDescription: string,
    redirectUri?: string,
    state?: string
  ) {
    const sanitized = sanitizeErrorDescription(errorDescription);
    super(sanitized);
    this.name = 'AuthorizationError';
    this.error = error;
    this.errorDescription = sanitized;
    this.redirectUri = redirectUri;
    this.state = state;
  }

  get redirectable(): boolean {
    return this.redirectUri !== undefined;
  }
}

const VALID_PROMPT_VALUES = ['none', 'login', 'consent', 'select_account'] as const;

const VALID_DISPLAY_VALUES = ['page', 'popup', 'touch', 'wap'] as const;

const ACR_VALUE_PATTERN = /^[\x21\x23-\x5B\x5D-\x7E]+$/;

const VALID_CODE_CHALLENGE_METHODS = ['S256'] as const;

const CODE_CHALLENGE_S256_LENGTH = 43;
const CODE_CHALLENGE_S256_PATTERN = /^[A-Za-z0-9\-_]+$/;

function matchRedirectUri(
  requestUri: string,
  registeredUris: string[],
  clientType?: 'confidential' | 'public'
): boolean {
  // [^core.authorization-request.1]
  if (registeredUris.includes(requestUri)) {
    return true;
  }

  // [^core.authorization-request.2]
  if (clientType !== 'public') {
    return false;
  }

  // [^core.authorization-request.3]
  try {
    const requestUrl = new URL(requestUri);
    if (isLoopbackHostname(requestUrl.hostname)) {
      return registeredUris.some((registeredUri) => {
        try {
          const registeredUrl = new URL(registeredUri);
          return (
            isLoopbackHostname(registeredUrl.hostname) &&
            requestUrl.protocol === registeredUrl.protocol &&
            requestUrl.hostname === registeredUrl.hostname &&
            requestUrl.pathname === registeredUrl.pathname &&
            requestUrl.search === registeredUrl.search
          );
        } catch {
          return false;
        }
      });
    }
  } catch {
  }

  return false;
}

const DANGEROUS_SCHEMES = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
  'blob:',
]);

export function validateRegisteredRedirectUris(registeredUris: string[]): void {
  for (const uri of registeredUris) {
    if (uri.includes('#')) {
      throw new AuthorizationError(
        AuthorizationErrorCode.ServerError,
        `Registered redirect_uri must not contain fragment: ${uri}`
      );
    }

    // [^core.authorization-request.4]
    const colonIndex = uri.indexOf(':');
    if (colonIndex === -1) {
      throw new AuthorizationError(
        AuthorizationErrorCode.ServerError,
        `Registered redirect_uri must include a scheme: ${uri}`
      );
    }
    const scheme = uri.slice(0, colonIndex + 1).toLowerCase();

    if (DANGEROUS_SCHEMES.has(scheme)) {
      throw new AuthorizationError(
        AuthorizationErrorCode.ServerError,
        `Registered redirect_uri uses a dangerous scheme: ${scheme} (${uri})`
      );
    }

    // [^core.authorization-request.5]
    if (scheme === 'http:') {
      let parsed: URL;
      try {
        parsed = new URL(uri);
      } catch {
        throw new AuthorizationError(
          AuthorizationErrorCode.ServerError,
          `Registered redirect_uri is not a valid URL: ${uri}`
        );
      }
      if (!isLoopbackHostname(parsed.hostname)) {
        throw new AuthorizationError(
          AuthorizationErrorCode.ServerError,
          `Registered redirect_uri must use https:// or loopback http:// — got ${uri}`
        );
      }
    }
  }
}

export function resolveRedirectUri(
  requestRedirectUri: string | undefined,
  registeredUris: string[],
  clientType?: 'confidential' | 'public'
): string {
  if (requestRedirectUri !== undefined) {
    // [^core.authorization-request.6]
    if (requestRedirectUri.includes('#')) {
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequest,
        'redirect_uri must not contain fragment'
      );
    }

    // [^core.authorization-request.7]
    if (!matchRedirectUri(requestRedirectUri, registeredUris, clientType)) {
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequest,
        'redirect_uri not registered'
      );
    }

    return requestRedirectUri;
  }

  // [^core.authorization-request.8]
  if (registeredUris.length === 1) {
    return registeredUris[0] as string;
  }

  // [^core.authorization-request.9]
  throw new AuthorizationError(
    AuthorizationErrorCode.InvalidRequest,
    'redirect_uri is required when multiple redirect URIs are registered'
  );
}

export function resolveAuthorizationRedirectUri(
  effectiveParams: Pick<AuthorizationRequestParams, 'redirect_uri'>,
  client: Pick<ClientInfo, 'redirectUris' | 'clientType'>,
): string {
  return resolveRedirectUri(
    effectiveParams.redirect_uri,
    client.redirectUris,
    client.clientType,
  );
}

export function validatePromptParameter(
  effectiveParams: Pick<AuthorizationRequestParams, 'prompt'>,
  redirectUri: string,
  state?: string
): string[] | undefined {
  if (effectiveParams.prompt === undefined) {
    return undefined;
  }
  return validatePrompt(effectiveParams.prompt, redirectUri, state);
}

export function validatePrompt(
  promptValue: string,
  redirectUri: string,
  state?: string
): string[] {
  const values = parsePromptValues(promptValue);
  validatePromptValues(values, redirectUri, state);
  validatePromptNoneNotCombined(values, redirectUri, state);
  return values;
}

export function parsePromptValues(promptValue: string): string[] {
  return promptValue.split(' ').filter((value) => value.length > 0);
}

export function validatePromptValues(
  promptValues: readonly string[],
  redirectUri: string,
  state?: string
): void {
  for (const value of promptValues) {
    if (!(VALID_PROMPT_VALUES as readonly string[]).includes(value)) {
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequest,
        `Invalid prompt value: ${value}`,
        redirectUri,
        state
      );
    }
  }
}

export function validatePromptNoneNotCombined(
  promptValues: readonly string[],
  redirectUri: string,
  state?: string
): void {
  if (promptValues.includes('none') && promptValues.length > 1) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'prompt value "none" must not be combined with other values',
      redirectUri,
      state
    );
  }
}

export function validateMaxAge(
  maxAgeValue: string,
  redirectUri: string,
  state?: string
): number {
  const num = Number(maxAgeValue);

  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'max_age must be a non-negative integer',
      redirectUri,
      state
    );
  }

  return num;
}

export function validateDefaultMaxAge(defaultMaxAge: number): number {
  if (
    !Number.isFinite(defaultMaxAge) ||
    !Number.isInteger(defaultMaxAge) ||
    defaultMaxAge < 0
  ) {
    throw new AuthorizationError(
      AuthorizationErrorCode.ServerError,
      'Registered default_max_age must be a non-negative integer'
    );
  }

  return defaultMaxAge;
}

export function resolveMaxAge(
  effectiveParams: Pick<AuthorizationRequestParams, 'max_age'>,
  client: Pick<ClientInfo, 'defaultMaxAge'>,
  redirectUri: string,
  state?: string
): number | undefined {
  if (effectiveParams.max_age !== undefined) {
    return validateMaxAge(effectiveParams.max_age, redirectUri, state);
  }
  if (client.defaultMaxAge !== undefined) {
    return validateDefaultMaxAge(client.defaultMaxAge);
  }
  return undefined;
}

export function validateCodeChallenge(
  codeChallenge: string | undefined,
  codeChallengeMethod: string | undefined,
  redirectUri: string,
  state?: string
): { codeChallenge: string; codeChallengeMethod: 'S256' } {
  const requiredCodeChallenge = requireCodeChallenge(codeChallenge, redirectUri, state);
  const requiredMethod = requireCodeChallengeMethod(codeChallengeMethod, redirectUri, state);
  const method = validateCodeChallengeMethod(requiredMethod, redirectUri, state);
  validateS256CodeChallenge(requiredCodeChallenge, redirectUri, state);

  return {
    codeChallenge: requiredCodeChallenge,
    codeChallengeMethod: method,
  };
}

export function requireCodeChallenge(
  codeChallenge: string | undefined,
  redirectUri: string,
  state?: string
): string {
  if (!codeChallenge) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Missing required parameter: code_challenge',
      redirectUri,
      state
    );
  }
  return codeChallenge;
}

export function requireCodeChallengeMethod(
  codeChallengeMethod: string | undefined,
  redirectUri: string,
  state?: string
): string {
  if (!codeChallengeMethod) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Missing required parameter: code_challenge_method',
      redirectUri,
      state
    );
  }
  return codeChallengeMethod;
}

export function validateCodeChallengeMethod(
  codeChallengeMethod: string,
  redirectUri: string,
  state?: string
): 'S256' {
  if (!(VALID_CODE_CHALLENGE_METHODS as readonly string[]).includes(codeChallengeMethod)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      `Unsupported code_challenge_method: ${codeChallengeMethod}`,
      redirectUri,
      state
    );
  }
  return codeChallengeMethod as 'S256';
}

export function validateS256CodeChallenge(
  codeChallenge: string,
  redirectUri: string,
  state?: string
): void {
  if (codeChallenge.length !== CODE_CHALLENGE_S256_LENGTH) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      `code_challenge must be a ${CODE_CHALLENGE_S256_LENGTH}-character base64url-encoded SHA-256 hash for S256`,
      redirectUri,
      state
    );
  }
  if (!CODE_CHALLENGE_S256_PATTERN.test(codeChallenge)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'code_challenge contains invalid characters (must be base64url: [A-Za-z0-9-_], 43 chars)',
      redirectUri,
      state
    );
  }
}

export function validateAuthorizationCodePkce(
  effectiveParams: Pick<AuthorizationRequestParams, 'code_challenge' | 'code_challenge_method'>,
  client: Pick<ClientInfo, 'clientType'>,
  redirectUri: string,
  state?: string,
  options: { allowNonPkceAuthorizationCodeFlow?: boolean } = {},
): { codeChallenge?: string; codeChallengeMethod?: 'S256' } {
  const codeChallenge = effectiveParams.code_challenge;
  const codeChallengeMethod = effectiveParams.code_challenge_method;
  const pkceOmitted =
    codeChallenge === undefined && codeChallengeMethod === undefined;
  if (
    pkceOmitted &&
    options.allowNonPkceAuthorizationCodeFlow === true &&
    client.clientType === 'confidential'
  ) {
    return {};
  }

  return validateCodeChallenge(
    codeChallenge,
    codeChallengeMethod,
    redirectUri,
    state,
  );
}

export async function resolveClientForAuthorization(
  params: Pick<AuthorizationRequestParams, 'client_id'>,
  clientResolver: ClientResolver,
): Promise<ClientInfo> {
  const clientId = params.client_id;
  if (!clientId) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Missing required parameter: client_id'
    );
  }

  const client = await clientResolver.findClient(clientId);
  if (!client) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Unknown client_id'
    );
  }

  // [^core.authorization-request.10]
  if (client.clientId !== clientId) {
    throw new AuthorizationError(
      AuthorizationErrorCode.ServerError,
      `ClientResolver returned mismatched clientId: expected "${clientId}", got "${client.clientId}". ` +
        'Ensure findClient returns data for the queried client_id. ' +
        'clientId mismatch detected.'
    );
  }

  return client;
}

export interface ResolvedRequestObjectParams {
  effectiveParams: AuthorizationRequestParams;
  requestObjectClaims?: Record<string, unknown>;
}

export interface ResolveRequestObjectOptions {
  loadJwks?: (header: { alg: string; kid?: string }) => Promise<JwkSet>;
  supportedSigningAlgs?: string[];
  allowUnsigned?: boolean;
  requestObjectSigningAlg?: string;
}

export async function resolveRequestObjectParams(
  params: AuthorizationRequestParams,
  options: ResolveRequestObjectOptions = {},
): Promise<ResolvedRequestObjectParams> {
  if (params.request === undefined) {
    return { effectiveParams: { ...params } };
  }

  let requestObjectClaims: Record<string, unknown>;
  try {
    requestObjectClaims = await parseRequestObject(params.request, {
      ...(options.loadJwks === undefined ? {} : { loadJwks: options.loadJwks }),
      supportedSigningAlgs: options.supportedSigningAlgs ?? [...SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS],
      allowUnsigned: options.allowUnsigned ?? false,
      ...(options.requestObjectSigningAlg === undefined
        ? {}
        : { requiredSigningAlg: options.requestObjectSigningAlg }),
    });
  } catch (e) {
    if (e instanceof RequestObjectError) {
      // [^core.authorization-request.11]
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequestObject,
        e.message,
      );
    }
    throw e;
  }

  return {
    effectiveParams: mergeRequestObjectParams(params, requestObjectClaims),
    requestObjectClaims,
  };
}

export function rejectUnsupportedRequestParams(
  params: Pick<AuthorizationRequestParams, 'request' | 'request_uri' | 'registration'>,
  redirectUri: string,
  state?: string,
  options: { requestParameterSupported?: boolean } = {},
): void {
  if (
    params.request !== undefined &&
    options.requestParameterSupported === false
  ) {
    throw new AuthorizationError(
      AuthorizationErrorCode.RequestNotSupported,
      'request parameter (Request Object) is not supported',
      redirectUri,
      state,
    );
  }

  if (params.request_uri !== undefined) {
    throw new AuthorizationError(
      AuthorizationErrorCode.RequestUriNotSupported,
      'request_uri parameter (Request Object by reference) is not supported',
      redirectUri,
      state,
    );
  }

  if (params.registration !== undefined) {
    throw new AuthorizationError(
      AuthorizationErrorCode.RegistrationNotSupported,
      'registration parameter is not supported',
      redirectUri,
      state,
    );
  }
}

export function validateRequestObjectConsistency(
  params: Pick<AuthorizationRequestParams, 'response_type' | 'client_id'>,
  requestObjectClaims: Record<string, unknown> | undefined,
  redirectUri: string,
  state?: string,
): void {
  if (requestObjectClaims === undefined) {
    return;
  }

  const roResponseType =
    typeof requestObjectClaims['response_type'] === 'string'
      ? (requestObjectClaims['response_type'] as string)
      : undefined;
  // [^core.authorization-request.12]
  if (
    roResponseType !== undefined &&
    (params.response_type === undefined ||
      normalizeResponseType(roResponseType) !== normalizeResponseType(params.response_type))
  ) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'request object response_type does not match the request',
      redirectUri,
      state,
    );
  }

  const roClientId =
    typeof requestObjectClaims['client_id'] === 'string'
      ? (requestObjectClaims['client_id'] as string)
      : undefined;
  if (roClientId !== undefined && roClientId !== params.client_id) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'request object client_id does not match the request',
      redirectUri,
      state,
    );
  }
}

export function validateResponseType(
  params: Pick<AuthorizationRequestParams, 'response_type'>,
  client: Pick<ClientInfo, 'responseTypes'>,
  redirectUri: string,
  state?: string,
  supportedResponseTypes: readonly AuthorizationResponseType[] = ['code'],
): AuthorizationResponseType {
  const responseType = validateSupportedResponseType(
    params.response_type,
    redirectUri,
    state,
    supportedResponseTypes,
  );
  validateClientResponseType(responseType, client.responseTypes, redirectUri, state);
  return responseType;
}

export interface AuthorizationScopeOptions {
  requireOpenIdScope?: boolean;
}

export function validateAuthorizationScope(
  queryParams: Pick<AuthorizationRequestParams, 'scope'>,
  effectiveParams: Pick<AuthorizationRequestParams, 'scope'>,
  redirectUri: string,
  state?: string,
  options: AuthorizationScopeOptions = {},
): string[] {
  const requireOpenIdScope = options.requireOpenIdScope ?? true;
  const queryScopeValue = requireOpenIdScope
    ? requireAuthorizationScope(queryParams.scope, redirectUri, state)
    : requireExplicitAuthorizationScope(queryParams.scope, redirectUri, state);

  const scopeValue = effectiveParams.scope ?? queryScopeValue;
  // [^core.authorization-request.13]
  const scope = parseScope(scopeValue);
  if (requireOpenIdScope) {
    validateOpenIdScope(scope, redirectUri, state);
  } else {
    validateAuthorizationScopeNotEmpty(scope, redirectUri, state);
  }

  return scope;
}

export function validateOpenIdScopeForResponseType(
  responseType: AuthorizationResponseType,
  scope: readonly string[],
  redirectUri: string,
  state?: string,
): void {
  if (responseType === 'code') {
    return;
  }
  validateOpenIdScope(scope, redirectUri, state);
}

export async function applyOfflineAccessPolicy(
  scope: string[],
  effectiveParams: AuthorizationRequestParams,
  promptValues: string[] | undefined,
  client: ClientInfo,
  isOfflineAccessGranted: OfflineAccessGrantedCallback = defaultIsOfflineAccessGranted,
): Promise<string[]> {
  if (!scope.includes('offline_access')) {
    return scope;
  }

  // [^core.authorization-request.14]
  if (!responseTypeIncludes(effectiveParams.response_type, 'code')) {
    return filterOfflineAccessScope(scope, false);
  }

  const granted = await isOfflineAccessGranted(effectiveParams, {
    promptValues: promptValues ?? [],
    client,
  });
  return filterOfflineAccessScope(scope, granted);
}

export function validateDisplayParameter(
  effectiveParams: Pick<AuthorizationRequestParams, 'display'>,
  redirectUri: string,
  state?: string,
): string | undefined {
  const display = effectiveParams.display;
  if (
    display !== undefined &&
    !(VALID_DISPLAY_VALUES as readonly string[]).includes(display)
  ) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      `Unsupported display value: ${display}`,
      redirectUri,
      state
    );
  }
  return display;
}

export function validateAcrValuesParameter(
  effectiveParams: Pick<AuthorizationRequestParams, 'acr_values'>,
  redirectUri: string,
  state?: string,
): string | undefined {
  if (effectiveParams.acr_values === undefined) {
    return undefined;
  }
  const acrValues = parseAcrValues(effectiveParams.acr_values);
  if (acrValues.length === 0) {
    return undefined;
  }
  validateAcrValues(acrValues, redirectUri, state);
  return acrValues.join(' ');
}

export function validateAcrValues(
  acrValues: readonly string[],
  redirectUri: string,
  state?: string,
): void {
  for (const value of acrValues) {
    if (!ACR_VALUE_PATTERN.test(value)) {
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequest,
        'acr_values must be space-separated values of visible ASCII characters other than double quote and backslash',
        redirectUri,
        state
      );
    }
  }
}

export function parseAudienceParameter(
  effectiveParams: Pick<AuthorizationRequestParams, 'audience'>,
): string[] | undefined {
  const audienceValue = effectiveParams.audience;
  if (audienceValue === undefined) {
    return undefined;
  }
  return audienceValue.split(' ').filter((a) => a.length > 0);
}

export function mergeRequestObjectParams(
  params: AuthorizationRequestParams,
  roClaims: Record<string, unknown>,
): AuthorizationRequestParams {
  // [^core.authorization-request.15]
  const overrideKeys = [
    'redirect_uri',
    'scope',
    'state',
    'nonce',
    'prompt',
    'display',
    'max_age',
    'ui_locales',
    'claims_locales',
    'acr_values',
    'login_hint',
    'id_token_hint',
    'audience',
    'code_challenge',
    'code_challenge_method',
    'response_mode',
  ] as const;
  const overrides: Record<string, string> = {};
  for (const key of overrideKeys) {
    const value = roClaims[key];
    if (value === undefined) continue;
    if (typeof value === 'string') {
      overrides[key] = value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      overrides[key] = String(value);
    }
  }

  // [^core.authorization-request.16]
  const claimsValue = roClaims['claims'];
  if (typeof claimsValue === 'string') {
    overrides['claims'] = claimsValue;
  } else if (
    typeof claimsValue === 'object' &&
    claimsValue !== null &&
    !Array.isArray(claimsValue)
  ) {
    overrides['claims'] = JSON.stringify(claimsValue);
  }

  // [^core.authorization-request.17]
  return { ...params, ...overrides };
}

export function parseClaimsRequestParameter(
  effectiveParams: Pick<AuthorizationRequestParams, 'claims'>,
  redirectUri: string,
  state?: string,
  maxLength: number = DEFAULT_MAX_CLAIMS_PARAMETER_LENGTH,
): ClaimsParameter | undefined {
  const raw = effectiveParams.claims;
  if (raw === undefined) return undefined;

  // [^core.authorization-request.18]
  if (raw.length > maxLength) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'claims parameter exceeds the maximum allowed length',
      redirectUri,
      state,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'claims parameter must be a JSON object',
      redirectUri,
      state,
    );
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'claims parameter must be a JSON object',
      redirectUri,
      state,
    );
  }

  const result: ClaimsParameter = {};
  const obj = parsed as Record<string, unknown>;
  const userinfo = sanitizeClaimsMember(obj['userinfo']);
  if (userinfo) result.userinfo = userinfo;
  const idToken = sanitizeClaimsMember(obj['id_token']);
  if (idToken) result.id_token = idToken;
  return result;
}

function sanitizeClaimsMember(
  value: unknown,
): Record<string, ClaimRequestValue> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  const result: Record<string, ClaimRequestValue> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (entry === null) {
      result[key] = null;
    } else if (typeof entry === 'object' && !Array.isArray(entry)) {
      result[key] = entry as ClaimRequestValue;
    }
  }
  return result;
}

export function validateSupportedResponseType(
  responseType: string | undefined,
  redirectUri: string,
  state?: string,
  supportedResponseTypes: readonly AuthorizationResponseType[] = ['code'],
): AuthorizationResponseType {
  if (!responseType) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Missing required parameter: response_type',
      redirectUri,
      state
    );
  }

  const normalized = normalizeResponseType(responseType);
  const supported = supportedResponseTypes.find((candidate) => candidate === normalized);
  if (supported === undefined) {
    throw new AuthorizationError(
      AuthorizationErrorCode.UnsupportedResponseType,
      `Unsupported response_type: ${responseType}`,
      redirectUri,
      state
    );
  }

  return supported;
}

export function validateClientResponseType(
  responseType: string,
  responseTypes: readonly string[] | undefined,
  redirectUri: string,
  state?: string,
): void {
  // [^core.authorization-request.19]
  const allowedResponseTypes = (responseTypes ?? ['code']).map(normalizeResponseType);
  if (!allowedResponseTypes.includes(normalizeResponseType(responseType))) {
    throw new AuthorizationError(
      AuthorizationErrorCode.UnauthorizedClient,
      `Client is not authorized to use response_type: ${responseType}`,
      redirectUri,
      state
    );
  }
}

export function validateClientScope(
  scope: readonly string[],
  registeredScope: readonly string[] | undefined,
  redirectUri: string,
  state?: string,
): void {
  const unregistered = findUnregisteredClientScopes(scope, registeredScope);
  if (unregistered.length > 0) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidScope,
      `Client is not registered for scope: ${unregistered.join(' ')}`,
      redirectUri,
      state
    );
  }
}

export function requireAuthorizationScope(
  queryScopeValue: string | undefined,
  redirectUri: string,
  state?: string,
): string {
  if (!queryScopeValue) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'Missing required parameter: scope',
      redirectUri,
      state
    );
  }

  return queryScopeValue;
}

export function requireExplicitAuthorizationScope(
  queryScopeValue: string | undefined,
  redirectUri: string,
  state?: string,
): string {
  if (!queryScopeValue) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidScope,
      'Missing scope: this authorization server defines no default scope',
      redirectUri,
      state
    );
  }

  return queryScopeValue;
}

export function validateAuthorizationScopeNotEmpty(
  scope: readonly string[],
  redirectUri: string,
  state?: string,
): void {
  if (scope.length === 0) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidScope,
      'scope must include at least one value',
      redirectUri,
      state
    );
  }
}

export function validateOpenIdScope(
  scope: readonly string[],
  redirectUri: string,
  state?: string,
): void {
  if (!scope.includes('openid')) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidScope,
      'scope must include openid',
      redirectUri,
      state
    );
  }
}

export function filterOfflineAccessScope(scope: string[], granted: boolean): string[] {
  return granted ? scope : scope.filter((value) => value !== 'offline_access');
}

export function appendAuthorizationResponse(redirectUri: string, parameters: URLSearchParams): string {
  const url = new URL(redirectUri);
  if (url.hash || redirectUri.includes('#')) throw new TypeError('Unexpected fragment in redirect URI');
  const [base, ...parts] = redirectUri.split('?');
  const query = parts.join('?');
  const existing = query ? query.split('&').filter(field => {
    const name = new URLSearchParams(field).keys().next().value;
    return name === undefined || !parameters.has(name);
  }) : [];
  return base + '?' + [...existing, parameters.toString()].join('&');
}
