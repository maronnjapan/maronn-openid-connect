import { buildFrontChannelLogoutUri } from './logout-uri';
import type { SessionEndedDependencies, SessionEndedInput } from '../feature';
import { frontchannelLogoutUriOf, isOpenableFrontchannelLogoutUri } from './client-metadata';

export async function frontchannelLogoutUrisOf(
  deps: Pick<SessionEndedDependencies, 'config' | 'clientResolver'>,
  input: Pick<SessionEndedInput, 'sid' | 'clientIds'>,
): Promise<{ frontchannelLogoutUris: string[] }> {
  const frontchannelLogoutUris: string[] = [];
  for (const clientId of input.clientIds) {
    const client = await deps.clientResolver.findClient(clientId);
    const logoutUri = client === null ? undefined : frontchannelLogoutUriOf(client);
    if (logoutUri === undefined || !isOpenableFrontchannelLogoutUri(logoutUri)) continue;
    frontchannelLogoutUris.push(
      buildFrontChannelLogoutUri({ logoutUri, issuer: deps.config.issuer, sessionId: input.sid }),
    );
  }
  return { frontchannelLogoutUris };
}
