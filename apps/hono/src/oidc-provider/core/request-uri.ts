import {
  AuthorizationError,
  AuthorizationErrorCode,
  type AuthorizationRequestParams,
} from './authorization-request';
import { validateClientJwksUri } from './client-jwks-uri';

export class RequestUriError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestUriError';
  }
}

export function isRequestUriError(error: unknown): error is RequestUriError {
  return error instanceof Error && error.name === 'RequestUriError';
}

export const DEFAULT_REQUEST_URI_OPTIONS = {
  maxLength: 512,
  timeoutMs: 3000,
  maxBytes: 65536,
} as const;

export interface RequestUriPolicy {
  allowInsecure?: boolean;
  maxLength?: number;
}

export function validateRequestUri(uri: string, policy: RequestUriPolicy = {}): string {
  const maxLength = policy.maxLength ?? DEFAULT_REQUEST_URI_OPTIONS.maxLength;
  if (typeof uri !== 'string' || uri.length === 0) {
    throw new RequestUriError('request_uri must be an absolute URI');
  }
  if (uri.length > maxLength) {
    throw new RequestUriError(`request_uri must be at most ${maxLength} characters`);
  }
  try {
    validateClientJwksUri(requestUriFetchUrl(uri), { allowInsecure: policy.allowInsecure === true });
  } catch {
    throw new RequestUriError(
      policy.allowInsecure === true
        ? 'request_uri must be an absolute http or https URI'
        : 'request_uri must be an absolute https URI of a public host',
    );
  }
  return uri;
}

export function requestUriFetchUrl(uri: string): string {
  const hashIndex = uri.indexOf('#');
  return hashIndex === -1 ? uri : uri.slice(0, hashIndex);
}

export function matchesRegisteredRequestUri(uri: string, registered: readonly string[]): boolean {
  return registered.includes(uri);
}

export interface FetchRequestObjectOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  policy?: RequestUriPolicy;
}

export async function fetchRequestObjectByReference(
  uri: string,
  options: FetchRequestObjectOptions = {},
): Promise<string> {
  validateRequestUri(uri, options.policy);
  const fetchRequestObject = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_URI_OPTIONS.timeoutMs;
  const maxBytes = options.maxBytes ?? DEFAULT_REQUEST_URI_OPTIONS.maxBytes;

  let response: Response;
  try {
    // [^core.request-uri.1]
    response = await fetchRequestObject(requestUriFetchUrl(uri), {
      method: 'GET',
      headers: { Accept: 'application/jwt' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new RequestUriError(`the request_uri request failed (${errorNameOf(e)})`);
  }

  if (response.status !== 200) {
    await discardBody(response);
    throw new RequestUriError(
      response.type === 'opaqueredirect'
        ? 'the request_uri answered a redirect'
        : `the request_uri answered HTTP ${response.status}`,
    );
  }
  const contentLength = response.headers.get('content-length')?.trim();
  if (contentLength !== undefined && /^[0-9]+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    await discardBody(response);
    throw new RequestUriError(`the request_uri document exceeds ${maxBytes} bytes`);
  }

  const body = (await readBodyWithin(response, maxBytes)).trim();
  if (body === '') {
    throw new RequestUriError('the request_uri document is empty');
  }
  return body;
}

export interface ResolveRequestUriOptions {
  load: (uri: string) => Promise<string>;
  registeredRequestUris?: readonly string[];
}

export async function resolveRequestUriParams(
  params: AuthorizationRequestParams,
  options: ResolveRequestUriOptions,
): Promise<AuthorizationRequestParams> {
  const requestUri = params.request_uri;
  if (requestUri === undefined) {
    return { ...params };
  }
  // [^core.request-uri.2]
  if (params.request !== undefined) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequest,
      'request and request_uri must not be used together',
    );
  }
  if (
    options.registeredRequestUris !== undefined &&
    !matchesRegisteredRequestUri(requestUri, options.registeredRequestUris)
  ) {
    throw new AuthorizationError(
      AuthorizationErrorCode.InvalidRequestUri,
      'request_uri is not registered for the client',
    );
  }

  let requestObject: string;
  try {
    requestObject = await options.load(requestUri);
  } catch (e) {
    // [^core.request-uri.3]
    if (isRequestUriError(e)) {
      throw new AuthorizationError(
        AuthorizationErrorCode.InvalidRequestUri,
        'the request_uri could not be retrieved',
      );
    }
    throw e;
  }

  const { request_uri: _fetched, ...rest } = params;
  return { ...rest, request: requestObject };
}

function errorNameOf(error: unknown): string {
  return error instanceof Error || (typeof error === 'object' && error !== null && 'name' in error)
    ? String((error as { name: unknown }).name)
    : 'Error';
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
  }
}

async function readBodyWithin(response: Response, maxBytes: number): Promise<string> {
  const body = response.body;
  if (body === null) {
    return '';
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RequestUriError(`the request_uri document exceeds ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
  } catch (e) {
    if (isRequestUriError(e)) throw e;
    // [^core.request-uri.4]
    throw new RequestUriError(`the request_uri document could not be read (${errorNameOf(e)})`);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new RequestUriError('the request_uri document is not UTF-8');
  }
}
