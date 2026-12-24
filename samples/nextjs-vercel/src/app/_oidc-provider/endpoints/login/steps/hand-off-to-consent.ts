import { buildSessionCookie } from '../../../cookies';
import { step } from '../../step';
import type { ProviderDependencies } from '../../../dependencies';

export const meta = step({
  id: 'hand-off-to-consent',
  endpoint: 'login',
  kind: 'persist',
  label: '認証したサブジェクトを同意のために保存する',
  function: 'handOffToConsent',
  consumes: ['transactionId', 'user', 'sessionId', 'authTime'],
  produces: ['outcome'],
  removable: false,
});

export async function handOffToConsent(
  deps: Pick<ProviderDependencies, 'authSessionStore'>,
  transactionId: string,
  subject: string,
  sessionId: string,
  authTime: number,
): Promise<{ kind: 'authenticated'; transactionId: string; cookies: string[] }> {
  const authSessionStore = deps.authSessionStore;
  await authSessionStore.set(transactionId, { subject, authTime, sessionId });
  return { kind: 'authenticated', transactionId, cookies: [buildSessionCookie(sessionId)] };
}
