import { CLIENT_ASSERTION_TYPE_JWT_BEARER, decodeClientAssertion } from './client-assertion';
import { sha256, timingSafeEqual } from './crypto-utils';
import { TokenError, TokenErrorCode } from './token-error';
import type { ClientAuthMethod, MutualTlsClientAuthMethod, TokenClientInfo } from './token-request';

export interface ClientAuthContext {
  params: Record<string, string | undefined>;
  authorizationHeader: string;
  mutualTls?: MutualTlsClientAuthentication | undefined;
}

export interface MutualTlsClientAuthentication {
  clientId: string;
  method: MutualTlsClientAuthMethod;
}

const MUTUAL_TLS_CLIENT_AUTH_METHODS: readonly ClientAuthMethod[] = ['tls_client_auth', 'self_signed_tls_client_auth'];

export function isMutualTlsClientAuthMethod(method: ClientAuthMethod): method is MutualTlsClientAuthMethod {
  return MUTUAL_TLS_CLIENT_AUTH_METHODS.includes(method);
}

function formUrlDecode(value: string): string {
  return decodeURIComponent(value.replace(/\+/g, '%20'));
}

function matchAuthScheme(
  authHeader: string,
  scheme: string,
): string | null {
  const spaceIndex = authHeader.indexOf(' ');
  if (spaceIndex === -1) {
    return null;
  }
  const headerScheme = authHeader.slice(0, spaceIndex).toLowerCase();
  if (headerScheme !== scheme.toLowerCase()) {
    return null;
  }
  return authHeader.slice(spaceIndex + 1);
}

function hasAuthScheme(authHeader: string, scheme: string): boolean {
  return matchAuthScheme(authHeader, scheme) !== null;
}

export function parseBasicClientCredentials(
  authHeader: string,
): { clientId: string; clientSecret: string } | null {
  const base64Credentials = matchAuthScheme(authHeader, 'Basic');
  if (base64Credentials === null) {
    return null;
  }
  let decoded: string;
  try {
    const binary = atob(base64Credentials);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    decoded = new TextDecoder().decode(bytes);
  } catch {
    return null;
  }

  const separatorIndex = decoded.indexOf(':');
  if (separatorIndex === -1) {
    return null;
  }

  // [^core.client-auth.1]
  try {
    return {
      clientId: formUrlDecode(decoded.slice(0, separatorIndex)),
      clientSecret: formUrlDecode(decoded.slice(separatorIndex + 1)),
    };
  } catch {
    return null;
  }
}

export interface PresentedClientCredentials {
  clientId: string;
  clientSecret?: string;
  clientAssertion?: string;
  method: ClientAuthMethod;
}

export function extractClientCredentials(
  context: ClientAuthContext,
): PresentedClientCredentials {
  const { params, authorizationHeader } = context;

  // [^core.client-auth.2]
  const clientAssertion = extractClientAssertion(params);
  if (clientAssertion !== undefined) {
    // [^core.client-auth.3]
    validateClientAssertionNotCombined(
      hasAuthScheme(authorizationHeader, 'Basic'),
      params.client_secret === '' ? undefined : params.client_secret,
    );
    return {
      clientId: resolveClientAssertionClientId(params.client_id, clientAssertion),
      clientAssertion,
      method: 'private_key_jwt',
    };
  }

  // [^core.client-auth.4]
  const postSecret =
    params.client_secret === '' ? undefined : params.client_secret;

  const hasBasicHeader = hasAuthScheme(authorizationHeader, 'Basic');
  const hasPostCredential =
    params.client_id !== undefined || postSecret !== undefined;

  // [^core.client-auth.5]
  validateSingleClientAuthMethod(hasBasicHeader, postSecret);

  let clientId: string | undefined;
  let clientSecret: string | undefined;

  if (hasBasicHeader) {
    const basic = parseBasicClientCredentials(authorizationHeader);
    if (!basic) {
      throw new TokenError(
        TokenErrorCode.InvalidClient,
        'Invalid Authorization header format',
      );
    }
    // [^core.client-auth.6]
    validateClientIdConsistency(params.client_id, basic.clientId);
    clientId = basic.clientId;
    clientSecret = basic.clientSecret;
  } else if (hasPostCredential) {
    clientId = params.client_id;
    clientSecret = postSecret;
  }

  // [^core.client-auth.7]
  const requiredClientId = requireClientId(clientId);

  const method = selectPresentedClientAuthMethod({
    hasBasicHeader,
    hasClientSecret: clientSecret !== undefined,
  });

  // [^core.client-auth.8]
  const mutualTlsMethod = method === 'none' ? selectMutualTlsClientAuthMethod(requiredClientId, context.mutualTls) : undefined;

  return { clientId: requiredClientId, clientSecret, method: mutualTlsMethod ?? method };
}

export function selectMutualTlsClientAuthMethod(
  clientId: string,
  mutualTls: MutualTlsClientAuthentication | undefined,
): MutualTlsClientAuthMethod | undefined {
  if (mutualTls === undefined || mutualTls.clientId !== clientId) return undefined;
  return mutualTls.method;
}

export function validateClientAuthMethod(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>,
  presented: Pick<PresentedClientCredentials, 'method' | 'clientSecret'>,
): void {
  const registeredMethods = selectRegisteredClientAuthMethods(client);

  // [^core.client-auth.9]
  if (registeredMethods.includes('none')) {
    validateClientAuthMethodAllowed(presented.method, registeredMethods);
    return;
  }

  // [^core.client-auth.10]
  if (presented.method === 'private_key_jwt') {
    validateClientAuthMethodAllowed(presented.method, registeredMethods);
    return;
  }

  // [^core.client-auth.11]
  if (isMutualTlsClientAuthMethod(presented.method)) {
    validateClientAuthMethodAllowed(presented.method, registeredMethods);
    return;
  }

  // [^core.client-auth.12]
  requireClientSecret(presented.clientSecret);

  // [^core.client-auth.13]
  validateClientAuthMethodAllowed(presented.method, registeredMethods);
}

export async function verifyClientSecret(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods' | 'clientSecret' | 'clientSecretHash'>,
  clientSecret: string | undefined,
): Promise<void> {
  if (isPublicTokenClient(client)) return;

  if (client.clientSecretHash !== undefined) {
    await verifyClientSecretHash(clientSecret, client.clientSecretHash);
    return;
  }
  await verifyClientSecretValue(clientSecret, client.clientSecret);
}

export async function hashClientSecret(clientSecret: string): Promise<string> {
  return sha256(clientSecret);
}

export function validateSingleClientAuthMethod(
  hasBasicHeader: boolean,
  postSecret: string | undefined,
): void {
  if (hasBasicHeader && postSecret !== undefined && postSecret !== '') {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'Multiple client authentication methods provided. Use either Authorization header or request body, not both.',
    );
  }
}

export function extractClientAssertion(
  params: Record<string, string | undefined>,
): string | undefined {
  const assertionType = params.client_assertion_type === '' ? undefined : params.client_assertion_type;
  const assertion = params.client_assertion === '' ? undefined : params.client_assertion;
  if (assertionType === undefined && assertion === undefined) {
    return undefined;
  }
  if (assertionType === undefined || assertion === undefined) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'client_assertion_type and client_assertion must be sent together',
    );
  }
  if (assertionType !== CLIENT_ASSERTION_TYPE_JWT_BEARER) {
    throw new TokenError(TokenErrorCode.InvalidClient, 'Unsupported client_assertion_type');
  }
  return assertion;
}

export function validateClientAssertionNotCombined(
  hasBasicHeader: boolean,
  postSecret: string | undefined,
): void {
  if (hasBasicHeader || (postSecret !== undefined && postSecret !== '')) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'Multiple client authentication methods provided. Use either client_assertion or a client secret, not both.',
    );
  }
}

export function resolveClientAssertionClientId(
  bodyClientId: string | undefined,
  clientAssertion: string,
): string {
  if (bodyClientId !== undefined && bodyClientId !== '') {
    return bodyClientId;
  }
  const subject = decodeClientAssertion(clientAssertion).claims['sub'];
  return requireClientId(typeof subject === 'string' ? subject : undefined);
}

export function validateClientIdConsistency(
  bodyClientId: string | undefined,
  basicClientId: string,
): void {
  if (
    bodyClientId !== undefined &&
    bodyClientId !== basicClientId
  ) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'client_id in request body does not match the Authorization header',
    );
  }
}

export function requireClientId(clientId: string | undefined): string {
  if (!clientId) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication required',
    );
  }
  return clientId;
}

export function selectPresentedClientAuthMethod(presented: {
  hasBasicHeader: boolean;
  hasClientSecret: boolean;
}): PresentedClientCredentials['method'] {
  if (presented.hasBasicHeader) return 'client_secret_basic';
  return presented.hasClientSecret ? 'client_secret_post' : 'none';
}

export function selectRegisteredClientAuthMethods(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>,
): ClientAuthMethod[] {
  const methods = client.tokenEndpointAuthMethods;
  if (methods === undefined) return ['client_secret_basic'];
  if (methods.includes('none') && methods.length > 1) {
    throw new Error('tokenEndpointAuthMethods must not list none together with another method');
  }
  return [...methods];
}

export function isPublicTokenClient(client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>): boolean {
  return selectRegisteredClientAuthMethods(client).includes('none');
}

export function requireClientSecret(clientSecret: string | undefined): string {
  if (!clientSecret) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication required',
    );
  }
  return clientSecret;
}

export function validateClientAuthMethodAllowed(
  presentedMethod: ClientAuthMethod,
  registeredMethods: readonly ClientAuthMethod[],
): void {
  if (!registeredMethods.includes(presentedMethod)) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication method is not registered for the client',
    );
  }
}

export async function verifyClientSecretValue(
  presentedSecret: string | undefined,
  registeredSecret: string | undefined,
): Promise<void> {
  const secretMatches =
    presentedSecret !== undefined &&
    presentedSecret !== '' &&
    (await timingSafeEqual(registeredSecret ?? '', presentedSecret));
  if (!secretMatches) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication failed',
    );
  }
}

export async function verifyClientSecretHash(
  presentedSecret: string | undefined,
  registeredHash: string,
): Promise<void> {
  const secretMatches =
    presentedSecret !== undefined &&
    presentedSecret !== '' &&
    (await timingSafeEqual(registeredHash, await hashClientSecret(presentedSecret)));
  if (!secretMatches) {
    throw new TokenError(
      TokenErrorCode.InvalidClient,
      'Client authentication failed',
    );
  }
}
