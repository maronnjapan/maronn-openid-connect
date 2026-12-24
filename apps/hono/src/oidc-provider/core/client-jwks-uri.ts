import { resolveJwkSigningAlg, rsaModulusBitLength } from './crypto-utils';
import type { ClientKeyLookupHint, ClientKeyPurpose, ClientKeyResolver } from './client-keys';
import type { Jwk, JwkSet } from './jwks';

export class ClientJwksUriError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClientJwksUriError';
  }
}

export function isClientJwksUriError(error: unknown): error is ClientJwksUriError {
  return (
    error instanceof Error &&
    error.name === 'ClientJwksUriError' &&
    typeof error.message === 'string'
  );
}

export const DEFAULT_CLIENT_JWKS_URI_OPTIONS = {
  timeoutMs: 3000,
  maxBytes: 65536,
  maxKeys: 32,
  ttlSeconds: 300,
  minTtlSeconds: 30,
  maxTtlSeconds: 300,
  refetchIntervalSeconds: 30,
  maxEntries: 1000,
} as const;

const JWKS_URI_MAX_LENGTH = 2048;

export interface ClientJwksUriPolicy {
  allowInsecure?: boolean;
}

export function validateClientJwksUri(uri: string, policy: ClientJwksUriPolicy = {}): string {
  if (typeof uri !== 'string' || uri.length === 0) {
    throw new ClientJwksUriError('jwks_uri must be an absolute URI');
  }
  if (uri.length > JWKS_URI_MAX_LENGTH) {
    throw new ClientJwksUriError(`jwks_uri must be at most ${JWKS_URI_MAX_LENGTH} characters`);
  }
  // [^core.client-jwks-uri.1]
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0020\u007f]/.test(uri)) {
    throw new ClientJwksUriError('jwks_uri must not contain whitespace or control characters');
  }

  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    throw new ClientJwksUriError('jwks_uri must be an absolute URI');
  }

  const allowInsecure = policy.allowInsecure === true;
  if (allowInsecure) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new ClientJwksUriError('jwks_uri must use http or https');
    }
  } else if (url.protocol !== 'https:') {
    throw new ClientJwksUriError('jwks_uri must use https');
  }

  // [^core.client-jwks-uri.2]
  if (uri.includes('#')) {
    throw new ClientJwksUriError('jwks_uri must not contain a fragment');
  }
  if (url.username !== '' || url.password !== '' || authorityOf(uri).includes('@')) {
    throw new ClientJwksUriError('jwks_uri must not contain userinfo');
  }

  if (!allowInsecure && isBlockedHost(url.hostname)) {
    throw new ClientJwksUriError('jwks_uri must not point to a loopback, private or link-local address');
  }
  return uri;
}

function authorityOf(uri: string): string {
  const start = uri.indexOf('//');
  if (start < 0) return '';
  const rest = uri.slice(start + 2);
  const end = rest.search(/[/?#\\]/);
  return end < 0 ? rest : rest.slice(0, end);
}

function isBlockedHost(hostname: string): boolean {
  const host = hostname.endsWith('.') ? hostname.slice(0, -1) : hostname;
  // [^core.client-jwks-uri.3]
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return true;
  }
  if (host.startsWith('[') && host.endsWith(']')) {
    const groups = parseIpv6Groups(host.slice(1, -1));
    return groups === undefined || isBlockedIpv6(groups);
  }
  const octets = parseIpv4Octets(host);
  return octets !== undefined && isBlockedIpv4(octets);
}

function parseIpv4Octets(host: string): number[] | undefined {
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return undefined;
  }
  const octets = host.split('.').map((octet) => Number(octet));
  return octets.every((octet) => octet <= 255) ? octets : undefined;
}

function isBlockedIpv4([a, b]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function parseIpv6Groups(address: string): number[] | undefined {
  let text = address.toLowerCase();
  const tail: number[] = [];
  const lastColon = text.lastIndexOf(':');
  if (lastColon < 0) return undefined;
  const last = text.slice(lastColon + 1);
  if (last.includes('.')) {
    const octets = parseIpv4Octets(last);
    if (octets === undefined) return undefined;
    tail.push((octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!);
    // [^core.client-jwks-uri.4]
    text = text.slice(0, lastColon + 1);
    if (!text.endsWith('::')) text = text.slice(0, -1);
  }
  const halves = text.split('::');
  if (halves.length > 2) return undefined;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return undefined;
  const hexGroups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest];
  if (!hexGroups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return undefined;
  return [...hexGroups.map((group) => parseInt(group, 16)), ...tail];
}

function isBlockedIpv6(groups: number[]): boolean {
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0] = groups;
  const firstFiveZero = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0;
  return (
    (firstFiveZero && g5 === 0) ||
    (firstFiveZero && g5 === 0xffff) ||
    (g0 & 0xfe00) === 0xfc00 ||
    (g0 & 0xffc0) === 0xfe80
  );
}

const PRIVATE_JWK_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];

const MIN_RSA_MODULUS_BITS = 2048;

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseClientJwkSet(document: unknown, options: { maxKeys?: number } = {}): JwkSet {
  const maxKeys = options.maxKeys ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.maxKeys;
  if (!isJsonObject(document) || !Array.isArray(document['keys'])) {
    throw new ClientJwksUriError('the jwks_uri document is not a JWK Set');
  }
  const entries: unknown[] = document['keys'];
  if (entries.length > maxKeys) {
    throw new ClientJwksUriError(`the jwks_uri JWK Set has more than ${maxKeys} keys`);
  }
  if (
    entries.some(
      (entry) => isJsonObject(entry) && (entry['kty'] === 'oct' || PRIVATE_JWK_MEMBERS.some((member) => member in entry)),
    )
  ) {
    throw new ClientJwksUriError('the jwks_uri JWK Set must not contain private or symmetric keys');
  }

  const keys: Jwk[] = [];
  for (const entry of entries) {
    const key = isJsonObject(entry) ? toSigningJwk(entry) : undefined;
    if (key !== undefined) {
      keys.push(key);
    }
  }
  return { keys };
}

function toSigningJwk(entry: Record<string, unknown>): Jwk | undefined {
  const { kty, kid, use, alg } = entry;
  if (use !== undefined && use !== 'sig') return undefined;
  if (kid !== undefined && typeof kid !== 'string') return undefined;
  if (alg !== undefined && typeof alg !== 'string') return undefined;
  const x5c = readJwkCertificateChain(entry['x5c']);
  const common = kid === undefined ? {} : { kid };

  if (kty === 'RSA') {
    const { n, e } = entry;
    if (typeof n !== 'string' || typeof e !== 'string') return undefined;
    const signingAlg = resolveJwkSigningAlg({ kty, ...(alg === undefined ? {} : { alg }) });
    if (signingAlg === undefined || !hasRsaModulusOfAtLeast(n, MIN_RSA_MODULUS_BITS)) return undefined;
    return { kty: 'RSA', ...common, use: 'sig', alg: signingAlg, n, e, ...(x5c === undefined ? {} : { x5c }) };
  }

  if (kty === 'EC') {
    const { crv, x, y } = entry;
    if (typeof crv !== 'string' || typeof x !== 'string' || typeof y !== 'string') return undefined;
    const signingAlg = resolveJwkSigningAlg({ kty, crv, ...(alg === undefined ? {} : { alg }) });
    if (signingAlg === undefined) return undefined;
    return { kty: 'EC', ...common, use: 'sig', alg: signingAlg, crv, x, y, ...(x5c === undefined ? {} : { x5c }) };
  }

  return undefined;
}

const BASE64_CERTIFICATE = /^[A-Za-z0-9+/]+={0,2}$/;

export function readJwkCertificateChain(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const chain: string[] = [];
  for (const certificate of value) {
    if (typeof certificate !== 'string' || !BASE64_CERTIFICATE.test(certificate)) return undefined;
    chain.push(certificate);
  }
  return chain;
}

function hasRsaModulusOfAtLeast(n: string, bits: number): boolean {
  try {
    return rsaModulusBitLength(n) >= bits;
  } catch {
    // [^core.client-jwks-uri.5]
    return false;
  }
}

export interface ClientJwksTtlPolicy {
  ttlSeconds?: number;
  minTtlSeconds?: number;
  maxTtlSeconds?: number;
}

const MAX_DELTA_SECONDS = 2147483648;

export function resolveClientJwksTtlSeconds(headers: Headers, policy: ClientJwksTtlPolicy = {}): number {
  const ttlSeconds = policy.ttlSeconds ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.ttlSeconds;
  const minTtlSeconds = policy.minTtlSeconds ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.minTtlSeconds;
  const maxTtlSeconds = policy.maxTtlSeconds ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.maxTtlSeconds;
  for (const [name, value] of Object.entries({ ttlSeconds, minTtlSeconds, maxTtlSeconds })) {
    if (typeof value !== 'number' || Number.isNaN(value) || value < 0) {
      throw new TypeError(`${name} must be a non-negative number`);
    }
  }
  if (minTtlSeconds > maxTtlSeconds) {
    throw new TypeError('minTtlSeconds must not be greater than maxTtlSeconds');
  }
  const clamp = (seconds: number): number => Math.min(maxTtlSeconds, Math.max(minTtlSeconds, seconds));

  const directives = parseCacheControl(headers.get('cache-control'));
  if (directives.some(({ name }) => name === 'no-store' || name === 'no-cache')) {
    return minTtlSeconds;
  }
  const maxAges = directives.filter(({ name }) => name === 'max-age');
  if (maxAges.length === 0) {
    return clamp(ttlSeconds);
  }
  const maxAge = maxAges.length === 1 ? parseDeltaSeconds(maxAges[0]!.value) : undefined;
  if (maxAge === undefined) {
    return minTtlSeconds;
  }
  const age = parseDeltaSeconds(headers.get('age')?.split(',')[0]?.trim()) ?? 0;
  return clamp(Math.max(0, maxAge - age));
}

function parseDeltaSeconds(value: string | undefined): number | undefined {
  if (value === undefined || !/^[0-9]+$/.test(value)) {
    return undefined;
  }
  return Math.min(Number(value), MAX_DELTA_SECONDS);
}

function parseCacheControl(value: string | null): Array<{ name: string; value?: string }> {
  if (value === null) {
    return [];
  }
  const segments: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!;
    if (quoted && char === '\\' && i + 1 < value.length) {
      current += char + value[i + 1];
      i++;
      continue;
    }
    if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      segments.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  segments.push(current);

  const directives: Array<{ name: string; value?: string }> = [];
  for (const segment of segments) {
    const trimmed = segment.trim();
    if (trimmed === '') continue;
    const equals = trimmed.indexOf('=');
    if (equals < 0) {
      directives.push({ name: trimmed.toLowerCase() });
      continue;
    }
    const name = trimmed.slice(0, equals).trim().toLowerCase();
    const raw = trimmed.slice(equals + 1).trim();
    directives.push({ name, value: unquote(raw) });
  }
  return directives;
}

function unquote(raw: string): string {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) {
    return raw;
  }
  return raw.slice(1, -1).replace(/\\(.)/g, '$1');
}

export interface FetchClientJwkSetOptions extends ClientJwksTtlPolicy {
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  maxKeys?: number;
  policy?: ClientJwksUriPolicy;
}

export interface FetchedClientJwkSet {
  jwks: JwkSet;
  ttlSeconds: number;
}

export async function fetchClientJwkSet(
  uri: string,
  options: FetchClientJwkSetOptions = {},
): Promise<FetchedClientJwkSet> {
  validateClientJwksUri(uri, options.policy);
  const fetchJwks = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.timeoutMs;
  const maxBytes = options.maxBytes ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.maxBytes;

  let response: Response;
  try {
    // [^core.client-jwks-uri.6]
    response = await fetchJwks(uri, {
      method: 'GET',
      headers: { Accept: 'application/jwk-set+json, application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ClientJwksUriError(`the jwks_uri request failed (${errorNameOf(e)})`);
  }

  if (response.status !== 200) {
    await discardBody(response);
    throw new ClientJwksUriError(
      response.type === 'opaqueredirect'
        ? 'the jwks_uri answered a redirect'
        : `the jwks_uri answered HTTP ${response.status}`,
    );
  }
  const contentLength = response.headers.get('content-length')?.trim();
  if (contentLength !== undefined && /^[0-9]+$/.test(contentLength) && Number(contentLength) > maxBytes) {
    await discardBody(response);
    throw new ClientJwksUriError(`the jwks_uri document exceeds ${maxBytes} bytes`);
  }

  const text = await readBodyWithin(response, maxBytes);
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    throw new ClientJwksUriError('the jwks_uri document is not JSON');
  }

  return {
    jwks: parseClientJwkSet(document, { maxKeys: options.maxKeys ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.maxKeys }),
    ttlSeconds: resolveClientJwksTtlSeconds(response.headers, options),
  };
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
        throw new ClientJwksUriError(`the jwks_uri document exceeds ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof ClientJwksUriError) throw e;
    // [^core.client-jwks-uri.7]
    throw new ClientJwksUriError(`the jwks_uri document could not be read (${errorNameOf(e)})`);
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
    throw new ClientJwksUriError('the jwks_uri document is not JSON');
  }
}

export interface ClientJwksUriLoadOptions extends FetchClientJwkSetOptions {
  refetchIntervalSeconds?: number;
  maxEntries?: number;
  now?: () => number;
}

export interface ClientJwksUriCache {
  load(uri: string, hint?: ClientKeyLookupHint, options?: ClientJwksUriLoadOptions): Promise<JwkSet>;
}

interface ClientJwksUriCacheEntry {
  jwks?: JwkSet;
  expiresAt: number;
  attemptedAt: number;
  failedAt?: number;
}

export function createClientJwksUriCache(): ClientJwksUriCache {
  const entries = new Map<string, ClientJwksUriCacheEntry>();
  const inflight = new Map<string, Promise<JwkSet>>();

  function store(uri: string, entry: ClientJwksUriCacheEntry, maxEntries: number): void {
    entries.delete(uri);
    entries.set(uri, entry);
    for (const oldest of entries.keys()) {
      if (entries.size <= maxEntries) break;
      entries.delete(oldest);
    }
  }

  function refresh(uri: string, options: ClientJwksUriLoadOptions, now: () => number): Promise<JwkSet> {
    const running = inflight.get(uri);
    if (running !== undefined) {
      return running;
    }
    const maxEntries = options.maxEntries ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.maxEntries;
    const attempt = (async (): Promise<JwkSet> => {
      const attemptedAt = now();
      try {
        const fetched = await fetchClientJwkSet(uri, options);
        store(uri, { jwks: fetched.jwks, expiresAt: attemptedAt + fetched.ttlSeconds * 1000, attemptedAt }, maxEntries);
        return fetched.jwks;
      } catch (e) {
        const previous = entries.get(uri);
        if (previous?.jwks !== undefined && now() < previous.expiresAt) {
          store(uri, { ...previous, attemptedAt }, maxEntries);
          return previous.jwks;
        }
        store(uri, { expiresAt: attemptedAt, attemptedAt, failedAt: attemptedAt }, maxEntries);
        throw e;
      }
    })();
    inflight.set(uri, attempt);
    const settle = (): void => {
      inflight.delete(uri);
    };
    attempt.then(settle, settle);
    return attempt;
  }

  return {
    async load(uri, hint = {}, options = {}) {
      validateClientJwksUri(uri, options.policy);
      const now = options.now ?? Date.now;
      const refetchIntervalMs =
        (options.refetchIntervalSeconds ?? DEFAULT_CLIENT_JWKS_URI_OPTIONS.refetchIntervalSeconds) * 1000;
      const entry = entries.get(uri);
      const time = now();

      if (entry?.jwks !== undefined && time < entry.expiresAt) {
        const knowsKid = hint.kid === undefined || entry.jwks.keys.some((key) => key.kid === hint.kid);
        if (knowsKid || time - entry.attemptedAt < refetchIntervalMs) {
          return copyOf(entry.jwks);
        }
        return copyOf(await refresh(uri, options, now));
      }
      if (entry?.failedAt !== undefined && time - entry.failedAt < refetchIntervalMs) {
        throw new ClientJwksUriError('the jwks_uri failed less than the refetch interval ago');
      }
      return copyOf(await refresh(uri, options, now));
    },
  };
}

function copyOf(jwks: JwkSet): JwkSet {
  return { keys: [...jwks.keys] };
}

export function withClientJwksUriKeys(
  base: ClientKeyResolver,
  options: ClientJwksUriKeyOptions,
): ClientKeyResolver {
  return {
    ...base,
    async findClientKeys(clientId, purpose, hint) {
      if (options.purposes.includes(purpose)) {
        const uri = await options.findJwksUri(clientId);
        if (uri !== undefined) {
          return options.load(uri, hint);
        }
      }
      return base.findClientKeys(clientId, purpose, hint);
    },
  };
}

export interface ClientJwksUriKeyOptions {
  findJwksUri(clientId: string): Promise<string | undefined>;
  purposes: readonly ClientKeyPurpose[];
  load(uri: string, hint?: ClientKeyLookupHint): Promise<JwkSet>;
}
