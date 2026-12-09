/**
 * EXPERIMENTAL — CIBA authentication device UI, approve or deny.
 *
 * The only state-changing step of the UI. The handler holds no logic: the
 * submit-decision step demands an OP session whose subject owns the record,
 * plus the per-record csrf_token from the session-gated listing, records the
 * decision and reports what happened as an outcome; respond() (../screens.ts)
 * turns the outcome into a screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { submitCibaDecision } from '../../../_oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision';
import { cibaDecisionSubmissionOf } from '../../../_oidc-provider/features/ciba/request';
import { signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respond } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 承認か拒否をリクエストに記録し、完了画面を返す。
 *
 * `POST /ciba/approve` の処理である。
 * `submitCibaDecision()` が、ログインしているエンドユーザーの決定（`decision`）を保留中の CIBA の認証リクエストに記録し、`respond()` がその結果を画面にする。
 * OP のセッションがなければ 401、`decision` が `approve` でも `deny` でもなければ 400 の OP のエラーページを返す。
 * リクエストが見つからない、期限切れ、決定済み、別のユーザー宛て、`csrf_token` が一致しない、のどれかに当たると、403 の OP のエラーページを返す。
 *
 * 署名鍵を使えないときは、ステップを呼ばずに 503 の `server_error` で応答する。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return signingKeysUnavailable();
  return respond(await submitCibaDecision(deps, await cibaDecisionSubmissionOf(request)));
}
