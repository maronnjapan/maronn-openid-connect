import { buildLogoutRequestBody, isSuccessfulLogoutResponse } from './logout-request.js';
import type { RegisteredClient } from '../../config.js';
import type { ProviderDependencies } from '../../dependencies.js';
import type { SessionEndedDependencies, SessionEndedInput } from '../feature.js';
import { backchannelLogoutUriOf, isAllowedBackchannelLogoutUri } from './client-metadata.js';
import { backchannelLogoutConfig } from './config.js';
import { selectLogoutTokenSigningKey, signLogoutToken } from './logout-token.js';

export async function sendLogoutRequest(
  deps: Pick<ProviderDependencies, 'config' | 'outboundFetch'>,
  input: { uri: string; logoutToken: string },
): Promise<boolean> {
  const { uri, logoutToken } = input;
  if (!isAllowedBackchannelLogoutUri(uri, deps.config.allowInsecureClientJwksUri)) {
    console.warn(
      `[oidc-provider] did not send a back-channel logout request to ${hostOf(uri)}: the backchannel_logout_uri is not an https URL of a public host without userinfo or a fragment`,
    );
    return false;
  }
  const fetchLogout = deps.outboundFetch ?? globalThis.fetch;
  let response: Response;
  try {
    // [^backchannel-logout.delivery.1]
    response = await fetchLogout(uri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: buildLogoutRequestBody(logoutToken),
      redirect: 'manual',
      signal: AbortSignal.timeout(backchannelLogoutConfig.requestTimeoutMs),
    });
  } catch (error) {
    console.warn(`[oidc-provider] the back-channel logout request to ${hostOf(uri)} failed (${errorNameOf(error)})`);
    return false;
  }
  try {
    await response.body?.cancel();
  } catch {
  }
  if (isSuccessfulLogoutResponse(response.status)) return true;
  console.warn(
    `[oidc-provider] the back-channel logout request to ${hostOf(uri)} was answered with ${
      response.type === 'opaqueredirect' ? 'a redirect' : `HTTP ${response.status}`
    }`,
  );
  return false;
}

export async function notifyBackchannelLogout(deps: SessionEndedDependencies, input: SessionEndedInput): Promise<void> {
  const issuedAt = Math.floor(Date.now() / 1000);
  await Promise.all(
    input.clientIds.map(async (clientId) => {
      let uri: string | undefined;
      try {
        const client = (await deps.clientResolver.findClient(clientId)) as RegisteredClient | null;
        uri = client === null ? undefined : backchannelLogoutUriOf(client);
        if (client === null || uri === undefined) return;
        const logoutToken = await signLogoutToken(deps, {
          signingKey: selectLogoutTokenSigningKey(deps, client),
          clientId,
          subject: input.subject,
          sid: input.sid,
          issuedAt,
        });
        await sendLogoutRequest(deps, { uri, logoutToken });
      } catch (error) {
        console.warn(
          `[oidc-provider] could not send a back-channel logout request${uri === undefined ? '' : ` to ${hostOf(uri)}`} (${errorNameOf(error)})`,
        );
      }
    }),
  );
}

function hostOf(uri: string): string {
  try {
    return new URL(uri).host;
  } catch {
    return 'an invalid URL';
  }
}

function errorNameOf(error: unknown): string {
  return error instanceof Error || (typeof error === 'object' && error !== null && 'name' in error)
    ? String((error as { name: unknown }).name)
    : 'Error';
}
