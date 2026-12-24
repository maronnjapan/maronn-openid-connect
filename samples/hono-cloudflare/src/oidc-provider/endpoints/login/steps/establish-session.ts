import { generateRandomString } from '../../../core/index.js';
import { step } from '../../step.js';
import type { ProviderDependencies } from '../../../dependencies.js';

export const meta = step({
  id: 'establish-session',
  endpoint: 'login',
  kind: 'persist',
  label: 'ブラウザに OP のセッションを確立する',
  spec: 'OIDC Core 1.0 §3.1.2.3',
  function: 'establishBrowserSession',
  consumes: ['user'],
  produces: ['sessionId', 'authTime'],
  removable: false,
});

export async function establishBrowserSession(
  deps: Pick<ProviderDependencies, 'browserSessionStore'>,
  subject: string,
): Promise<{ sessionId: string; authTime: number }> {
  const browserSessionStore = deps.browserSessionStore;
  const authTime = Math.floor(Date.now() / 1000);
  const sessionId = await generateRandomString(32);
  await browserSessionStore.set(sessionId, { subject, authTime });
  return { sessionId, authTime };
}
