/**
 * What the provider keeps and tells about a browser session while a logout
 * feature identifies the browser sessions to the clients (the
 * session.identifiesSessions hook of features/feature.ts): the sid of the ID
 * Tokens (OIDC Front-Channel Logout 1.0 §3, Back-Channel Logout 1.0 §2.1)
 * and the clients the session logged into (Back-Channel Logout 1.0 §2.3), so
 * the logout endpoint knows whom to tell when it ends the session.
 *
 * Base code reads both here, and hands the sid to the token issuers of the
 * Implicit and Hybrid Flows as an argument. A module of those features must
 * not read features/enabled.ts: its feature.ts imports it, and enabled.ts
 * loads that feature.ts, which would read the handler of the module before
 * the module defined it.
 *
 * The four places of the browser flows that hand a grant to a client call
 * recordLoggedInClient(): the issue-authorization-code step of /authorize
 * (for the code, and after the response type handler of the Implicit or
 * Hybrid Flow), and the record-consent step of /consent (which the consent
 * steps of the Implicit and Hybrid Flows call too).
 */
import type { ProviderDependencies } from './dependencies.js';
import { features } from './features/enabled.js';
import { identifiesSessionsOf } from './features/feature.js';
import { sessionIdClaimOf } from './session.js';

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

/**
 * ID トークンに入れる `sid` を返す。
 *
 * 機能のどれかがブラウザのセッションをクライアントに示すとき（`identifiesSessionsOf(features)`）だけ、セッション ID から計算した値（`sessionIdClaimOf()`）を返す。
 * それ以外のときは `undefined` を返す。
 * セッション ID がないとき（`offline_access` のリフレッシュトークン、`sessionId` を返さない `sessionResolver` など）も `undefined` を返す。
 * トークンエンドポイント、認可エンドポイント、同意のエンドポイントの ID トークンは、どれもこの値を入れるので、同じセッションの ID トークンの `sid` は揃う。
 *
 * @spec OIDC Front-Channel Logout 1.0 §3
 * @spec OIDC Back-Channel Logout 1.0 §2.1
 */
export async function idTokenSidOf(sessionId: string | undefined): Promise<string | undefined> {
  if (sessionId === undefined || !identifiesSessionsOf(features)) return undefined;
  return sessionIdClaimOf(sessionId);
}
