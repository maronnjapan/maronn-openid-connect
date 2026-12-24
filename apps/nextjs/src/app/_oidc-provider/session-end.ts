import type { ProviderDependencies } from './dependencies';
import { features } from './features/enabled';
import { sessionEndedOf, type SessionEndedDependencies, type SessionEndedInput } from './features/feature';
import { sessionIdClaimOf } from './session';

export interface EndedBrowserSession {
  cookies: string[];
  frontchannelLogoutUris: string[];
}

export async function endBrowserSession(
  deps: Pick<ProviderDependencies, 'browserSessionStore'> & SessionEndedDependencies,
  sessionId: string | undefined,
): Promise<EndedBrowserSession> {
  const ended: EndedBrowserSession = { cookies: [], frontchannelLogoutUris: [] };
  if (!sessionId) return ended;
  const session = await deps.browserSessionStore.get(sessionId);
  const clientIds = session === undefined ? [] : await deps.browserSessionStore.listClients(sessionId);
  await deps.browserSessionStore.delete(sessionId);
  if (session === undefined) return ended;

  const input: SessionEndedInput = {
    sessionId,
    sid: await sessionIdClaimOf(sessionId),
    subject: session.subject,
    clientIds,
  };
  // [^session-end.1]
  for (const feature of features) {
    try {
      const result = await sessionEndedOf([feature], deps, input);
      ended.cookies.push(...result.cookies);
      ended.frontchannelLogoutUris.push(...result.frontchannelLogoutUris);
    } catch {
      console.warn(`[oidc-provider] the session.ended hook of the feature ${feature.id} failed; the logout went on without it`);
    }
  }
  return ended;
}
