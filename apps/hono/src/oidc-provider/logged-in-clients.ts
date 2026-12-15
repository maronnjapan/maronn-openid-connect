/**
 * The clients a browser session logged into (OIDC Back-Channel Logout 1.0
 * §2.3): the provider records them while a logout feature identifies the
 * browser sessions to the clients (the session.identifiesSessions hook of
 * features/feature.ts), so the logout endpoint knows whom to tell when it
 * ends the session. The four places of the browser flows that hand a grant to
 * a client call recordLoggedInClient(): the issue-authorization-code step of
 * /authorize, the response type handlers of the Implicit and Hybrid Flows,
 * and the record-consent step of /consent.
 */
import type { ProviderDependencies } from './dependencies.js';
import { features } from './features/enabled.js';
import { identifiesSessionsOf } from './features/feature.js';

/**
 * ブラウザのセッションに、グラントを渡したクライアントを記録する。
 *
 * 機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf(features)`）だけ記録する。
 * セッション ID がないとき（`sessionResolver` を差し替え、`sessionId` を返さないときなど）も記録しない。
 * 記録したクライアントには、ログアウトのエンドポイントがセッションを終えたときに、機能がログアウトを知らせる。
 *
 * @spec OIDC Back-Channel Logout 1.0 §2.3
 * @spec OIDC Front-Channel Logout 1.0 §3
 */
export async function recordLoggedInClient(
  deps: Pick<ProviderDependencies, 'browserSessionStore'>,
  sessionId: string | undefined,
  clientId: string,
): Promise<void> {
  if (sessionId === undefined || !identifiesSessionsOf(features)) return;
  await deps.browserSessionStore.addClient(sessionId, clientId);
}
