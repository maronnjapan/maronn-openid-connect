import type { SessionInfo, SessionResolver } from './core/index.js';

export interface SessionRequestInput {
  cookie: string | null;
}

export type CustomSessionRequestInput = Omit<SessionRequestInput, 'cookie'>;

export interface CompletedLoginMethod {
  method: string;
  amr: readonly string[];
  time: number;
}

export interface ProviderSession extends SessionInfo {
  loginMethods?: readonly CompletedLoginMethod[];
}

export type ProviderSessionResolver = SessionResolver<SessionRequestInput, ProviderSession>;

export async function sessionIdClaimOf(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sid:${sessionId}`));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function loginAmrOf(session: Pick<ProviderSession, 'loginMethods'>): string[] | undefined {
  if (session.loginMethods === undefined) return undefined;
  return [...new Set(session.loginMethods.flatMap(({ amr }) => amr))];
}
