import type { ProviderDependencies } from './dependencies.js';
import { features } from './features/enabled.js';
import { identifiesSessionsOf } from './features/feature.js';
import { sessionIdClaimOf } from './session.js';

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
