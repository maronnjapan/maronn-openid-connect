import { createCibaLoginTransaction } from '../../../verification.js';
import { buildCibaLoginBindingCookie } from '../../../cookies.js';
import { parseSessionId } from '../../../../../cookies.js';
import { type CibaDeviceRequestInput, type CibaOutcome, remainingSeconds, listPendingRequests } from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'prepare-device',
  endpoint: 'ciba',
  feature: 'ciba',
  kind: 'resolve',
  label: '保留中のリクエストを並べるか、ログインを始める',
  function: 'prepareCibaDevice',
  consumes: ['input'],
  produces: ['loginTransaction'],
  removable: false,
});

export async function prepareCibaDevice(
  deps: Pick<
    ProviderDependencies,
    'browserSessionStore' | 'cibaLoginTransactionStore' | 'cibaAuthenticationRequestStore'
  >,
  input: CibaDeviceRequestInput,
): Promise<CibaOutcome> {
  const browserSessionStore = deps.browserSessionStore;
  const loginTransactionStore = deps.cibaLoginTransactionStore;

  const sessionId = parseSessionId(input.cookie);
  const session = sessionId ? await browserSessionStore.get(sessionId) : undefined;
  if (session) {
    return { kind: 'pending_requests', requests: await listPendingRequests(deps, session.subject), cookies: [] };
  }

  const { record, bindingSecret } = await createCibaLoginTransaction(loginTransactionStore);
  const cookie = buildCibaLoginBindingCookie(
    record.id,
    bindingSecret,
    remainingSeconds(record.expiresAt),
  );
  return {
    kind: 'login',
    loginTransactionId: record.id,
    csrfToken: record.csrfToken,
    cookies: [cookie],
  };
}
