import { createCibaLoginTransaction } from '../../../verification.js';
import { buildCibaLoginBindingCookie } from '../../../cookies.js';
import { parseSessionId } from '../../../../../cookies.js';
import { type CibaDeviceRequestInput, type CibaOutcome, remainingSeconds, listPendingRequests } from '../outcome.js';
import { offersPasswordLogin } from '../../../../../endpoints/login/password-login.js';
import { step } from '../../../../../endpoints/step.js';
import { missingLoginMethodsError } from '../../../../../login-policy.js';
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
    'browserSessionStore' | 'cibaLoginTransactionStore' | 'cibaAuthenticationRequestStore' | 'loginMethods' | 'loginPolicy'
  >,
  input: CibaDeviceRequestInput,
): Promise<CibaOutcome> {
  const browserSessionStore = deps.browserSessionStore;
  const loginTransactionStore = deps.cibaLoginTransactionStore;

  const sessionId = parseSessionId(input.cookie);
  const session = sessionId ? await browserSessionStore.get(sessionId) : undefined;
  if (session) {
    const pending = await listPendingRequests(deps, session, input.request);
    return 'kind' in pending ? pending : { kind: 'pending_requests', requests: pending.requests, cookies: [] };
  }
  // [^ciba.ciba.prepare-device.1]
  if (!offersPasswordLogin(deps)) return missingLoginMethodsError();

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
