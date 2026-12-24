## renderConsentPage

同意フォームを描画して返し、このブラウザが続けられるトランザクションがなければ `undefined` を返す（`GET /consent`）。

フォームは、URL の `transaction_id` がトランザクションの Cookie と一致するときだけ描画する。
送信を受ける処理（`submitConsent()`）は、Cookie、URL、フォームの値がすべて一致することを求めるので、`transaction_id` はフォームの送信先の URL と隠しフィールドに、`csrf_token` は隠しフィールドに残す。

表示するスコープは、このエンドユーザーが実際に許可できるものだけである。
クライアントは、`client_name`、ロゴ、ポリシーへのリンクで示し、名前を登録していなければ `client_id` で示す（OIDC Dynamic Client Registration 1.0 §2、client-summary.tsx）。

`steps.config.ts` の関数が応答を返したときは、フォームを描画せず、`/consent/answer` へ移す（`answerConsentPage()`）。

## answerConsentPage

`steps.config.ts` の関数が同意画面の代わりに返した応答を、そのまま送る（`GET /consent/answer`）。

Next.js のページは、ステータスもヘッダーも本文も決められないので、`renderConsentPage()` はこのルートへ移す。
ここで同じステップと関数をもう一度動かし、応答を得る。
関数が今度は応答を返さなければ、同意画面へ戻す。

## submitConsentDecision

同意の決定を処理し、認可レスポンスで応答する（`POST /consent/decision`）。

承認でも拒否でも、認可レスポンスを認可リクエストのレスポンスモードで返し（302 のリダイレクトか、`form_post` のフォーム）、結果に入っている Cookie（トランザクションの Cookie を消すもの）を付ける。

フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、`csrf_token` が一致しないとき、決定の値が `approve` でも `deny` でもないときは、ブラウザを OP のエラー画面へ 303 でリダイレクトする。
ログインのステップが保存したサブジェクトがないまま承認されたときは、`/login` へ 303 でリダイレクトする。
URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。

[^1]: OIDC Core 1.0 Section 3.1.2.4 / 3.1.2.6: no decision was obtained, which is not the same as the End-User denying — so the browser stays on the OP's own error page instead of being sent back to the client. 'approve' and 'deny' are the values the logic accepts; the buttons of the form above must keep sending exactly those.
[^2]: The login step was skipped or its hand-off expired: sign in again for the same transaction. The form's transaction_id is the one the cookie names (the load-transaction step checked it).
[^3]: Approved or denied: the authorization response, in the response mode the request asked for (a redirect, or the form a form_post response is posted from).
