import { generateRandomString } from '../../core/index.js';
import { computeSessionState, originOf } from './session-state.js';
import type { AuthorizationResponseExtras, SessionAuthorizationResponseInput, SessionEndedResult } from '../feature.js';

export const BROWSER_STATE_COOKIE_NAME = 'oidc_browser_state';

export async function browserStateOf(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`browser-state:${sessionId}`));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildBrowserStateCookie(value: string): string {
  return `${BROWSER_STATE_COOKIE_NAME}=${value}; Secure; SameSite=None; Path=/`;
}

export async function sessionStateResponseOf(input: SessionAuthorizationResponseInput): Promise<AuthorizationResponseExtras> {
  const browserState = await browserStateOf(input.sessionId);
  const sessionState = await computeSessionState({
    clientId: input.clientId,
    origin: originOf(input.redirectUri) ?? 'null',
    browserState,
    salt: generateRandomString(16),
  });
  return { parameters: { session_state: sessionState }, cookies: [buildBrowserStateCookie(browserState)] };
}

export async function overwriteBrowserState(): Promise<SessionEndedResult> {
  return { cookies: [buildBrowserStateCookie(generateRandomString(32))] };
}
