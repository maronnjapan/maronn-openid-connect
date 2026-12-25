import { generateRandomString } from '../../../core/index.js';
import type { CompletedLoginMethod } from '../../../session.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'establish-session',
  endpoint: 'login',
  kind: 'persist',
  label: 'ブラウザに OP のセッションを確立する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'establishBrowserSession',
  consumes: ['user', 'login'],
  produces: ['sessionId', 'authTime'],
  removable: false,
});

export async function establishBrowserSession(
  deps: Pick<ProviderDependencies, 'browserSessionStore' | 'loginPolicy'>,
  subject: string,
  loginMethods: readonly CompletedLoginMethod[],
): Promise<{ sessionId: string; authTime: number }> {
  const browserSessionStore = deps.browserSessionStore;
  const authTime = Math.floor(Date.now() / 1000);
  const sessionId = await generateRandomString(32);
  // [^login.establish-session.1]
  const record = deps.loginPolicy === undefined ? {} : { loginMethods };
  await browserSessionStore.set(sessionId, { subject, authTime, ...record });
  return { sessionId, authTime };
}
