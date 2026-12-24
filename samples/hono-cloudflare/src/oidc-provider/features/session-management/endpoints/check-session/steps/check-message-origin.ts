import { originOf } from '../../../session-state.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'check-message-origin',
  endpoint: 'check-session',
  feature: 'session-management',
  kind: 'validate',
  label: 'メッセージの送り主がクライアントのオリジンかを確かめる',
  spec: 'OpenID Connect Session Management 1.0 §3.2',
  function: 'checkMessageOrigin',
  calls: ['clientResolver.findClient'],
  consumes: ['input'],
  produces: ['expected'],
  removable: false,
});

export interface OriginCheckInput {
  clientId: string | null;
  origin: string | null;
}

export async function checkMessageOrigin(
  deps: Pick<ProviderDependencies, 'clientResolver'>,
  input: OriginCheckInput,
): Promise<boolean> {
  const { clientId, origin } = input;
  if (!clientId || !origin) return false;
  const client = await deps.clientResolver.findClient(clientId);
  if (client === null) return false;
  return client.redirectUris.some((redirectUri) => originOf(redirectUri) === origin);
}
