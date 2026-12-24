import {
  normalizeResponseType,
  resolveJwkSigningAlg,
  responseTypeIncludes,
  SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS,
  validateRegisteredRedirectUris,
  type JwkSet,
} from '../../core/index.js';
import {
  defineOwnProperty,
  isJsonObject,
  validateApplicationType,
  validateContacts,
  validateDefaultMaxAge,
  validateDisplayString,
  validateHttpUrl,
  validateJwks,
  validateJwksUri,
  validateRedirectUrisForApplicationType,
  validateRequestObjectSigningAlg,
  validateRequestUris,
  validateScope,
  validateSigningAlg,
} from './metadata-values.js';
import { ClientRegistrationError } from './registration-error.js';

export interface ParsedClientRegistration {
  metadata: Record<string, unknown>;
  softwareStatement?: string;
}

export interface ParseClientRegistrationBodyOptions {
  maxBodyBytes?: number;
}

const DEFAULT_MAX_BODY_BYTES = 16384;

export function parseClientRegistrationBody(
  rawBody: string,
  options?: ParseClientRegistrationBodyOptions,
): ParsedClientRegistration {
  const maxBodyBytes = options?.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (new TextEncoder().encode(rawBody).length > maxBodyBytes) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      'request body must not exceed the configured maximum size',
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new ClientRegistrationError('invalid_client_metadata', 'request body must be valid JSON');
  }
  if (!isJsonObject(parsed)) {
    throw new ClientRegistrationError('invalid_client_metadata', 'request body must be a JSON object');
  }

  const metadata: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(parsed)) {
    if (name === 'software_statement') continue;
    defineOwnProperty(metadata, name, value);
  }
  const softwareStatement = parsed['software_statement'];
  if (softwareStatement === undefined) {
    return { metadata };
  }
  if (typeof softwareStatement !== 'string') {
    throw new ClientRegistrationError('invalid_software_statement', 'software_statement must be a string');
  }
  return { metadata, softwareStatement };
}

export type CustomClientMetadataValidator = (
  value: unknown,
  metadata: Readonly<Record<string, unknown>>,
) => unknown;

export interface ValidateClientMetadataOptions {
  tokenEndpointAuthMethods?: readonly string[];
  grantTypes?: readonly string[];
  responseTypes?: readonly string[];
  scopes?: readonly string[];
  idTokenSigningAlgValuesSupported?: readonly string[];
  userinfoSigningAlgValuesSupported?: readonly string[];
  acceptJwksUri?: boolean;
  allowInsecureJwksUri?: boolean;
  requestObjectSigningAlgValuesSupported?: readonly string[];
  tokenEndpointAuthSigningAlgValuesSupported?: readonly string[];
  acceptRequestUris?: boolean;
  allowInsecureRequestUris?: boolean;
  customMetadata?: Readonly<Record<string, CustomClientMetadataValidator>>;
}

export interface ValidatedClientRegistration {
  redirectUris: string[];
  tokenEndpointAuthMethod: string;
  grantTypes: string[];
  responseTypes: string[];
  applicationType: 'web' | 'native';
  scope?: string[];
  defaultMaxAge?: number;
  idTokenSignedResponseAlg: string;
  userinfoSignedResponseAlg?: string;
  jwks?: JwkSet;
  jwksUri?: string;
  requestObjectSigningAlg?: string;
  tokenEndpointAuthSigningAlg?: string;
  requestUris?: string[];
  clientName?: string;
  clientUri?: string;
  logoUri?: string;
  policyUri?: string;
  tosUri?: string;
  metadata: Record<string, unknown>;
}

export const DEFAULT_TOKEN_ENDPOINT_AUTH_METHODS: readonly string[] = [
  'client_secret_basic',
  'client_secret_post',
  'none',
];

export const DEFAULT_GRANT_TYPES: readonly string[] = ['authorization_code', 'refresh_token'];

export const DEFAULT_RESPONSE_TYPES: readonly string[] = ['code'];

const DEFAULT_SIGNING_ALGS: readonly string[] = ['RS256'];

export const STANDARD_CLIENT_METADATA_NAMES: readonly string[] = [
  'redirect_uris',
  'token_endpoint_auth_method',
  'grant_types',
  'response_types',
  'client_name',
  'client_uri',
  'logo_uri',
  'tos_uri',
  'policy_uri',
  'contacts',
  'scope',
  'software_id',
  'software_version',
  'application_type',
  'jwks',
  'jwks_uri',
  'default_max_age',
  'id_token_signed_response_alg',
  'userinfo_signed_response_alg',
  'request_object_signing_alg',
  'token_endpoint_auth_signing_alg',
  'request_uris',
  'software_statement',
];

const CLIENT_NAME_MAX_LENGTH = 128;
const SOFTWARE_ID_MAX_LENGTH = 128;
const SOFTWARE_VERSION_MAX_LENGTH = 64;

export function validateClientMetadata(
  metadata: Readonly<Record<string, unknown>>,
  options?: ValidateClientMetadataOptions,
): ValidatedClientRegistration {
  const tokenEndpointAuthMethods = options?.tokenEndpointAuthMethods ?? DEFAULT_TOKEN_ENDPOINT_AUTH_METHODS;
  const grantTypesSupported = options?.grantTypes ?? DEFAULT_GRANT_TYPES;
  const responseTypesSupported = options?.responseTypes ?? DEFAULT_RESPONSE_TYPES;

  const redirectUris = validateRedirectUris(metadata['redirect_uris']);
  const tokenEndpointAuthMethod = validateTokenEndpointAuthMethod(
    metadata['token_endpoint_auth_method'],
    tokenEndpointAuthMethods,
  );
  const grantTypes = validateGrantTypes(metadata['grant_types'], grantTypesSupported);
  const responseTypes = validateResponseTypes(metadata['response_types'], responseTypesSupported);
  validateGrantAndResponseTypeConsistency(grantTypes, responseTypes);
  // [^dynamic-client-registration.registration-request.1]
  const applicationType = validateApplicationType(
    metadata['application_type'] === undefined ? 'web' : metadata['application_type'],
  );
  validateRedirectUrisForApplicationType(redirectUris, applicationType, grantTypes);
  // [^dynamic-client-registration.registration-request.2]
  const idTokenSignedResponseAlg = validateSigningAlg(
    metadata['id_token_signed_response_alg'] === undefined ? 'RS256' : metadata['id_token_signed_response_alg'],
    'id_token_signed_response_alg',
    options?.idTokenSigningAlgValuesSupported ?? DEFAULT_SIGNING_ALGS,
  );

  const registered: Record<string, unknown> = {
    redirect_uris: [...redirectUris],
    token_endpoint_auth_method: tokenEndpointAuthMethod,
    grant_types: [...grantTypes],
    response_types: [...responseTypes],
    application_type: applicationType,
  };
  const validated: ValidatedClientRegistration = {
    redirectUris,
    tokenEndpointAuthMethod,
    grantTypes,
    responseTypes,
    applicationType,
    idTokenSignedResponseAlg,
    metadata: registered,
  };

  if (metadata['client_name'] !== undefined) {
    const clientName = validateDisplayString(metadata['client_name'], 'client_name', CLIENT_NAME_MAX_LENGTH);
    validated.clientName = clientName;
    registered['client_name'] = clientName;
  }
  // [^dynamic-client-registration.registration-request.3]
  const displayUris = [
    ['client_uri', 'clientUri'],
    ['logo_uri', 'logoUri'],
    ['tos_uri', 'tosUri'],
    ['policy_uri', 'policyUri'],
  ] as const;
  for (const [name, field] of displayUris) {
    if (metadata[name] !== undefined) {
      const uri = validateHttpUrl(metadata[name], name);
      validated[field] = uri;
      registered[name] = uri;
    }
  }
  if (metadata['contacts'] !== undefined) {
    registered['contacts'] = validateContacts(metadata['contacts']);
  }
  if (metadata['scope'] !== undefined) {
    const scope = validateScope(metadata['scope'], options?.scopes);
    validated.scope = scope;
    registered['scope'] = scope.join(' ');
  }
  if (metadata['software_id'] !== undefined) {
    registered['software_id'] = validateDisplayString(metadata['software_id'], 'software_id', SOFTWARE_ID_MAX_LENGTH);
  }
  if (metadata['software_version'] !== undefined) {
    registered['software_version'] = validateDisplayString(
      metadata['software_version'],
      'software_version',
      SOFTWARE_VERSION_MAX_LENGTH,
    );
  }
  if (metadata['jwks'] !== undefined && metadata['jwks_uri'] !== undefined) {
    // [^dynamic-client-registration.registration-request.4]
    throw new ClientRegistrationError('invalid_client_metadata', 'jwks and jwks_uri must not both be present');
  }
  if (metadata['jwks'] !== undefined) {
    const jwks = validateJwks(metadata['jwks']);
    validated.jwks = jwks;
    registered['jwks'] = { keys: jwks.keys.map((key) => ({ ...key })) };
  }
  // [^dynamic-client-registration.registration-request.5]
  if (metadata['jwks_uri'] !== undefined && options?.acceptJwksUri !== false) {
    const jwksUri = validateJwksUri(metadata['jwks_uri'], options?.allowInsecureJwksUri === true);
    validated.jwksUri = jwksUri;
    registered['jwks_uri'] = jwksUri;
  }
  if (metadata['default_max_age'] !== undefined) {
    const defaultMaxAge = validateDefaultMaxAge(metadata['default_max_age']);
    validated.defaultMaxAge = defaultMaxAge;
    registered['default_max_age'] = defaultMaxAge;
  }
  registered['id_token_signed_response_alg'] = idTokenSignedResponseAlg;
  if (metadata['userinfo_signed_response_alg'] !== undefined) {
    const alg = validateSigningAlg(
      metadata['userinfo_signed_response_alg'],
      'userinfo_signed_response_alg',
      options?.userinfoSigningAlgValuesSupported ?? DEFAULT_SIGNING_ALGS,
    );
    validated.userinfoSignedResponseAlg = alg;
    registered['userinfo_signed_response_alg'] = alg;
  }
  // [^dynamic-client-registration.registration-request.6]
  const requestObjectSigningAlgs = options?.requestObjectSigningAlgValuesSupported;
  if (metadata['request_object_signing_alg'] !== undefined && requestObjectSigningAlgs !== undefined) {
    const alg = validateRequestObjectSigningAlg(metadata['request_object_signing_alg'], requestObjectSigningAlgs);
    // [^dynamic-client-registration.registration-request.7]
    if (alg !== 'none' && validated.jwks !== undefined && !validated.jwks.keys.some((key) => resolveJwkSigningAlg(key) === alg)) {
      throw new ClientRegistrationError(
        'invalid_client_metadata',
        'jwks must contain a key that can be used with the request_object_signing_alg',
      );
    }
    validated.requestObjectSigningAlg = alg;
    registered['request_object_signing_alg'] = alg;
  }
  // [^dynamic-client-registration.registration-request.8]
  if (tokenEndpointAuthMethod === 'private_key_jwt' && validated.jwks === undefined && validated.jwksUri === undefined) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      'private_key_jwt requires jwks or jwks_uri',
    );
  }
  if (metadata['token_endpoint_auth_signing_alg'] !== undefined) {
    // [^dynamic-client-registration.registration-request.9]
    const alg = validateSigningAlg(
      metadata['token_endpoint_auth_signing_alg'],
      'token_endpoint_auth_signing_alg',
      (options?.tokenEndpointAuthSigningAlgValuesSupported ?? SUPPORTED_CLIENT_ASSERTION_SIGNING_ALGS).filter(
        (supported) => supported !== 'none',
      ),
    );
    // [^dynamic-client-registration.registration-request.10]
    if (validated.jwks !== undefined && !validated.jwks.keys.some((key) => resolveJwkSigningAlg(key) === alg)) {
      throw new ClientRegistrationError(
        'invalid_client_metadata',
        'jwks must contain a key that can be used with the token_endpoint_auth_signing_alg',
      );
    }
    validated.tokenEndpointAuthSigningAlg = alg;
    registered['token_endpoint_auth_signing_alg'] = alg;
  }
  // [^dynamic-client-registration.registration-request.11]
  if (metadata['request_uris'] !== undefined && options?.acceptRequestUris === true) {
    const requestUris = validateRequestUris(metadata['request_uris'], options.allowInsecureRequestUris === true);
    validated.requestUris = requestUris;
    registered['request_uris'] = [...requestUris];
  }
  if (metadata['software_statement'] !== undefined) {
    // [^dynamic-client-registration.registration-request.12]
    const softwareStatement = metadata['software_statement'];
    if (typeof softwareStatement !== 'string') {
      throw new ClientRegistrationError('invalid_software_statement', 'software_statement must be a string');
    }
    registered['software_statement'] = softwareStatement;
  }

  for (const [name, validate] of Object.entries(options?.customMetadata ?? {})) {
    if (STANDARD_CLIENT_METADATA_NAMES.includes(name)) {
      throw new TypeError(`custom client metadata must not redefine the standard field ${name}`);
    }
    const value = validate(metadata[name], metadata);
    if (value !== undefined) {
      defineOwnProperty(registered, name, value);
    }
  }

  return validated;
}

export interface ValidateClientRegistrationOptions
  extends ParseClientRegistrationBodyOptions,
    ValidateClientMetadataOptions {}

export function validateClientRegistrationRequest(
  rawBody: string,
  options?: ValidateClientRegistrationOptions,
): ValidatedClientRegistration {
  const { metadata } = parseClientRegistrationBody(rawBody, options);
  return validateClientMetadata(metadata, options);
}

function validateRedirectUris(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every((uri) => typeof uri === 'string')) {
    throw new ClientRegistrationError(
      'invalid_redirect_uri',
      'redirect_uris must be a non-empty array of strings',
    );
  }
  try {
    validateRegisteredRedirectUris(value);
  } catch {
    throw new ClientRegistrationError(
      'invalid_redirect_uri',
      'each redirect_uri must be an absolute URI without a fragment and must not use a dangerous scheme or non-loopback http',
    );
  }
  return [...value];
}

function validateTokenEndpointAuthMethod(value: unknown, supported: readonly string[]): string {
  if (value === undefined) {
    return 'client_secret_basic';
  }
  if (typeof value !== 'string' || !supported.includes(value)) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      `token_endpoint_auth_method must be one of ${supported.join(', ')}`,
    );
  }
  return value;
}

function validateGrantTypes(value: unknown, supported: readonly string[]): string[] {
  if (value === undefined) {
    return ['authorization_code'];
  }
  if (!Array.isArray(value) || !value.every((grantType) => typeof grantType === 'string' && supported.includes(grantType))) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      `grant_types must be an array containing only ${supported.join(', ')}`,
    );
  }
  return [...new Set(value as string[])];
}

function validateResponseTypes(value: unknown, supported: readonly string[]): string[] {
  if (value === undefined) {
    return ['code'];
  }
  const normalizedSupported = supported.map((responseType) => normalizeResponseType(responseType));
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every(
      (responseType) =>
        typeof responseType === 'string' && normalizedSupported.includes(normalizeResponseType(responseType)),
    )
  ) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      `response_types must be a non-empty array containing only ${normalizedSupported.join(', ')}`,
    );
  }
  return [...new Set((value as string[]).map((responseType) => normalizeResponseType(responseType)))];
}

function validateGrantAndResponseTypeConsistency(grantTypes: readonly string[], responseTypes: readonly string[]): void {
  const usesCode = responseTypes.some((responseType) => responseTypeIncludes(responseType, 'code'));
  const usesImplicit = responseTypes.some(
    (responseType) => responseTypeIncludes(responseType, 'token') || responseTypeIncludes(responseType, 'id_token'),
  );
  const consistent =
    usesCode === grantTypes.includes('authorization_code') && usesImplicit === grantTypes.includes('implicit');
  if (!consistent) {
    throw new ClientRegistrationError(
      'invalid_client_metadata',
      'grant_types and response_types must be consistent: code requires authorization_code, token and id_token require implicit',
    );
  }
}
