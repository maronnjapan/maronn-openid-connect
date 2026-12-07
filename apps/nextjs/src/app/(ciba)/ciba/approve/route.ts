/**
 * EXPERIMENTAL — CIBA authentication device UI, approve or deny.
 *
 * The only state-changing step of the UI. It demands an OP session whose
 * subject owns the record, plus the per-record csrf_token from the
 * session-gated listing. No binding cookie is needed here: the approval is
 * already bound to the authenticated session, so knowing an auth_req_id gives
 * an attacker no step to forge.
 *
 * The step, submitCibaDecision() of
 * _oidc-provider/features/ciba/endpoints/ciba/steps/, is the one the routers
 * of Hono, Express and Fastify call; respondToCiba() of ../screens.ts turns
 * its outcome into the next screen.
 *
 * Backed by @maronn-openid-connect/experimental, whose API is NOT stable.
 */
import { cibaCookiesOf } from '../../../_oidc-provider/features/ciba/endpoints/ciba/request';
import { submitCibaDecision } from '../../../_oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision';
import { readFormFields, signingKeysUnavailable } from '../../../_oidc-provider/http';
import { dependencies } from '../../../_oidc-provider/provider';
import { respondToCiba } from '../screens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * 承認か拒否をリクエストに記録し、完了画面を返す。
 *
 * ログインしているエンドユーザーが `POST /ciba/approve` で送った決定（`decision`）を、保留中の CIBA の認証リクエストに記録する。
 * 記録するのは Hono などと同じステップ `submitCibaDecision()` で、その結果を `respondToCiba()` が画面にする。
 * 認証リクエストの承認と拒否を決める処理なので、リクエストの宛先と同じユーザーの OP のセッションと、セッションがあるときにだけ一覧で渡すリクエストごとの `csrf_token` の両方を求める。
 *
 * 承認では、リクエストを `approved` にしてセッションの `auth_time` と新しいグラント ID を記録し、スコープを `resolveGrantableScopes()` で絞って保存する。
 * 同意とグラントも記録する。
 * 拒否では、リクエストを `denied` にする。
 * クライアントは、次のポーリングで `/token` からトークンか `access_denied` を受け取る。
 *
 * OP のセッションがなければ 401、`decision` が `approve` でも `deny` でもなければ 400 の OP のエラーページを返す。
 * リクエストが見つからない、期限切れ、決定済み、別のユーザー宛て、`csrf_token` が一致しない、のどれかに当たると、403 の OP のエラーページを返す。
 * 署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (deps === undefined) return signingKeysUnavailable();
  const form = await readFormFields(request);
  return respondToCiba(
    await submitCibaDecision(deps, cibaCookiesOf(request), {
      authReqId: String(form.get('auth_req_id') ?? ''),
      csrfToken: String(form.get('csrf_token') ?? ''),
      decision: String(form.get('decision') ?? ''),
    }),
  );
}
