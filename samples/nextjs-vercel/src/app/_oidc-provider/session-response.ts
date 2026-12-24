import { features } from './features/enabled';
import { authorizationResponseExtrasOf, type AuthorizationResponseExtras } from './features/feature';

export async function sessionResponseExtrasOf(
  sessionId: string | undefined,
  response: { clientId: string; redirectUri: string },
): Promise<AuthorizationResponseExtras> {
  if (!sessionId) return { parameters: {}, cookies: [] };
  return authorizationResponseExtrasOf(features, { ...response, sessionId });
}
