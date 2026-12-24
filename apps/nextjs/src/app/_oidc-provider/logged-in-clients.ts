import type { ProviderDependencies } from './dependencies';
import { features } from './features/enabled';
import { identifiesSessionsOf } from './features/feature';
import { sessionIdClaimOf } from './session';

export async function recordLoggedInClient(
  deps: Pick<ProviderDependencies, 'browserSessionStore'>,
  sessionId: string | undefined,
  clientId: string,
): Promise<void> {
  if (sessionId === undefined || !identifiesSessionsOf(features)) return;
  await deps.browserSessionStore.addClient(sessionId, clientId);
}

export async function idTokenSidOf(sessionId: string | undefined): Promise<string | undefined> {
  if (sessionId === undefined || !identifiesSessionsOf(features)) return undefined;
  return sessionIdClaimOf(sessionId);
}
