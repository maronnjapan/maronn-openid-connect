/**
 * Helpers for the tests of the flows the features add beside the
 * authorization code flow: the device verification screens, the CIBA
 * authentication device screens and RP-Initiated Logout.
 *
 * The records come with fixed values (override what a test is about), and a
 * browser session is a store entry plus the Cookie header that names it.
 * mountRoutes() of context.ts serves the screens of a feature on a store of
 * the test's own.
 */
import { buildIdTokenPayload, generateIdToken } from '../oidc-provider/core/index.js';
import type { CibaAuthenticationRequestRecord } from '../oidc-provider/features/ciba/request-store.js';
import type { DeviceAuthorizationRecord } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { buildSessionCookie } from '../oidc-provider/cookies.js';
import type { BrowserSessionInfo, ProviderStores } from '../oidc-provider/store.js';
import { TEST_ISSUER } from './context.js';
import { rs256Key } from './keys.js';

/** The auth_time of the browser sessions signInBrowser() creates. */
export const SESSION_AUTH_TIME = 1_700_000_000;

/**
 * Put a browser (OP) session for subject into the stores, and return its id
 * with the Cookie header a browser holding it sends. loginMethods is what a
 * provider with a loginPolicy records of the login.
 */
export async function signInBrowser(
  stores: ProviderStores,
  subject: string,
  authTime = SESSION_AUTH_TIME,
  loginMethods?: BrowserSessionInfo['loginMethods'],
): Promise<{ sessionId: string; cookie: string }> {
  const sessionId = 'session-' + crypto.randomUUID();
  await stores.browserSessionStore.set(sessionId, { subject, authTime, ...(loginMethods && { loginMethods }) });
  return { sessionId, cookie: cookieHeaderOf([buildSessionCookie(sessionId)]) };
}

/**
 * The Cookie request header a browser sends back for the given Set-Cookie
 * values: the name=value pairs without the attributes, cleared cookies
 * (empty value) left out.
 */
export function cookieHeaderOf(setCookies: readonly string[]): string {
  return setCookies
    .map((cookie) => cookie.split(';')[0] ?? '')
    .filter((pair) => !pair.endsWith('='))
    .join('; ');
}

/** The login methods of a browser that signed in with a password alone. */
export const PASSWORD_ONLY = [{ method: 'password', amr: ['pwd'], time: SESSION_AUTH_TIME }];

/** The answer to an approval that needs more login methods than the browser signed in with. */
export const MISSING_LOGIN_METHODS = {
  kind: 'error',
  error: 'Sign in from an application with every login method this provider requires, then try again.',
  statusCode: 403,
};

/** What the mappers of the screens take out of a request that carries this Cookie header (null: none). */
export function requestWith(cookie: string | null): { cookie: string | null; request: { cookie: string | null } } {
  return { cookie, request: { cookie } };
}

/** The value of the cookie name in a Set-Cookie value, or undefined when it is another cookie. */
export function cookieValueOf(setCookie: string, name: string): string | undefined {
  const pair = setCookie.split(';')[0] ?? '';
  return pair.startsWith(name + '=') ? pair.slice(name.length + 1) : undefined;
}

/** A pending device authorization record (RFC 8628 §3.2) that expires in 600 seconds. */
export function pendingDeviceRecord(overrides: Partial<DeviceAuthorizationRecord> = {}): DeviceAuthorizationRecord {
  const now = Date.now();
  return {
    deviceCode: 'device-code-' + crypto.randomUUID(),
    userCode: 'BCDFGHJK',
    userCodeDisplay: 'BCDF-GHJK',
    clientId: 'device-client',
    scope: ['openid', 'profile'],
    status: 'pending',
    createdAt: new Date(now),
    expiresAt: new Date(now + 600_000),
    interval: 5,
    lastPolledAt: null,
    csrfToken: null,
    bindingHash: null,
    loginAttempts: 0,
    ...overrides,
  };
}

/** A pending CIBA authentication request for alice (CIBA Core 1.0 §7.3) that expires in 120 seconds. */
export function pendingCibaRecord(
  overrides: Partial<CibaAuthenticationRequestRecord> = {},
): CibaAuthenticationRequestRecord {
  const now = Date.now();
  return {
    authReqId: 'auth-req-' + crypto.randomUUID(),
    clientId: 'ciba-client',
    subject: 'alice',
    scope: ['openid', 'profile'],
    status: 'pending',
    createdAt: new Date(now),
    expiresAt: new Date(now + 120_000),
    interval: 5,
    lastPolledAt: null,
    csrfToken: null,
    ...overrides,
  };
}

/**
 * An ID Token the provider of the tests issued (signed with the key of
 * keys.ts that providerDependencies() and mountRoutes() use), to present as
 * id_token_hint.
 */
export async function signIdToken(input: {
  subject: string;
  clientId: string;
  issuer?: string;
  expiresIn?: number;
  issuedAt?: number;
  idTokenAudiences?: string[];
}): Promise<string> {
  const key = await rs256Key();
  const payload = buildIdTokenPayload({
    issuer: input.issuer ?? TEST_ISSUER,
    subject: input.subject,
    clientId: input.clientId,
    scope: ['openid'],
    expiresIn: input.expiresIn ?? 3600,
    issuedAt: input.issuedAt,
    idTokenAudiences: input.idTokenAudiences,
  });
  return generateIdToken({ payload, privateKey: key.privateKey, keyId: key.keyId });
}

/** The payload of a JWT, without verifying it. */
export function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const segment = jwt.split('.')[1] ?? '';
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}
