import type { SessionResolver } from './core/index.js';

export interface SessionRequestInput {
  cookie: string | null;
}

export type CustomSessionRequestInput = Omit<SessionRequestInput, 'cookie'>;

export type ProviderSessionResolver = SessionResolver<SessionRequestInput>;

export async function sessionIdClaimOf(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`sid:${sessionId}`));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
