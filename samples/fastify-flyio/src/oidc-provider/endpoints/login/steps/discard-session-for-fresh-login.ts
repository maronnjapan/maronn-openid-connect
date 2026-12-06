import type { AuthTransaction } from '@maronn-openid-connect/core';
import { parseSessionId } from '../../../cookies.js';
import type { ProviderDependencies } from '../../../dependencies.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'discard-session-for-fresh-login',
  endpoint: 'login',
  kind: 'persist',
  label: 'prompt=login: 既存のセッションを破棄する',
  spec: 'OIDC Core 1.0 §3.1.2.1',
  function: 'discardSessionForFreshLogin',
  consumes: ['transactionId', 'transaction'],
  produces: [],
  removable: false,
});

/** What the step reads from the request (sessionCookieOf() of ../request.ts). */
export interface SessionCookieInput {
  /** The Cookie header, which carries the session cookie of the OP session the browser is in; null when absent. */
  cookie: string | null;
}

/**
 * `prompt=login` などなら、既存のセッションを削除する。
 *
 * `prompt` に `login` か `select_account` が含まれるときは、改めての認証が必要である（OIDC Core 1.0 §3.1.2.1）。
 * そのため、新しいセッションを確立する前に、このトランザクションの認証セッションと、Cookie が指す OP のセッションを削除する。
 * どちらの値も含まれないときは何もしない。
 * `prompt` は空白区切りの一覧として読む。
 *
 * @spec OIDC Core 1.0 §3.1.2.1
 */
export async function discardSessionForFreshLogin(
  deps: Pick<ProviderDependencies, 'authSessionStore' | 'browserSessionStore'>,
  transactionId: string,
  transaction: AuthTransaction,
  session: SessionCookieInput,
): Promise<void> {
  const promptValues = transaction.prompt?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!promptValues.includes('login') && !promptValues.includes('select_account')) return;
  await deps.authSessionStore.delete(transactionId);
  const existingSessionId = parseSessionId(session.cookie);
  if (existingSessionId) await deps.browserSessionStore.delete(existingSessionId);
}
