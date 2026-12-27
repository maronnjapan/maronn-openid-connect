import { listPendingCibaRequests } from '../../../verification.js';
import { resolveGrantableScopes } from '../../../../../scopes.js';
import { requireScreenLogin } from '../../../../../screen-login.js';
import {
  type CibaDeviceRequestInput,
  type CibaOutcome,
  cibaApprovalLoginOf,
  cibaScreenLoginOf,
} from '../outcome.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';

export const meta = step({
  id: 'prepare-device',
  endpoint: 'ciba',
  feature: 'ciba',
  kind: 'resolve',
  label: 'ログインを求め、保留中のリクエストを並べる',
  function: 'prepareCibaDevice',
  consumes: ['input'],
  produces: ['session'],
  removable: false,
});

export async function prepareCibaDevice(
  deps: Pick<
    ProviderDependencies,
    | 'config'
    | 'browserSessionStore'
    | 'transactionStore'
    | 'cibaAuthenticationRequestStore'
    | 'loginMethods'
    | 'loginPolicy'
  >,
  input: CibaDeviceRequestInput,
): Promise<CibaOutcome> {
  // [^ciba.ciba.prepare-device.1]
  const login = await requireScreenLogin(deps, input.request, cibaScreenLoginOf(deps.config.issuer));
  if (login.kind === 'login') return login;
  const { subject } = login.session;

  const pending = await listPendingCibaRequests({ subject, store: deps.cibaAuthenticationRequestStore });
  // [^ciba.ciba.prepare-device.2]
  for (const record of pending) {
    const approval = await requireScreenLogin(deps, input.request, cibaApprovalLoginOf(record));
    if (approval.kind === 'login') return approval;
  }
  const requests = await Promise.all(
    pending.map(async (record) => ({
      authReqId: record.authReqId,
      clientId: record.clientId,
      scopes: await resolveGrantableScopes(record.scope, subject),
      bindingMessage: record.bindingMessage,
      expiresInSeconds: remainingSeconds(record.expiresAt),
      csrfToken: record.csrfToken ?? '',
    })),
  );
  return { kind: 'pending_requests', requests };
}

function remainingSeconds(expiresAt: Date): number {
  return Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
}
