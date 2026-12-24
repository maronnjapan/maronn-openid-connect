## renderLoginPage

ログインフォームを描画して返し、このブラウザが続けられるトランザクションがなければ `undefined` を返す（`GET /login`）。

フォームは、URL の `transaction_id` がトランザクションの Cookie と一致するときだけ描画する。
送信を受ける処理（`submitLogin()`）は、Cookie、URL、フォームの値がすべて一致することを求めるので、`transaction_id` はフォームの送信先の URL と隠しフィールドに、`csrf_token` は隠しフィールドに残す。
トランザクションの Cookie がないとき、トランザクションが見つからない、終わっている、期限切れのどれかのときは、`undefined` を返す。

フォームの上には、認可を求めているクライアントの `client_name`、`logo_uri`、`policy_uri`、`tos_uri` を表示する（OIDC Dynamic Client Registration 1.0 §2、client-summary.tsx）。
クエリに `error=invalid_credentials` があれば、認証に失敗したことと、残りの試行回数（`remaining`）を表示する。

`steps.config.ts` の関数が応答を返したときは、フォームを描画せず、`/login/answer` へ移す（`answerLoginPage()`）。

## answerLoginPage

`steps.config.ts` の関数がログイン画面の代わりに返した応答を、そのまま送る（`GET /login/answer`）。

Next.js のページは、ステータスもヘッダーも本文も決められないので、`renderLoginPage()` はこのルートへ移す。
ここで同じステップと関数をもう一度動かし、応答を得る。
関数が今度は応答を返さなければ、ログイン画面へ戻す。

## submitLoginForm

ログインフォームの送信を処理し、次の画面へリダイレクトする（`POST /login/submit`）。

認証に成功すると、OP のセッションの Cookie を付けて `/consent` へ 303 でリダイレクトする。
認証情報が誤っていて試行回数が残っていれば、`error=invalid_credentials` と残りの回数（`remaining`）を付けて `/login` へ 303 でリダイレクトし、フォームを再表示させる。
試行回数を使い切ったとき、フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、`csrf_token` が一致しないときは、OP のエラー画面へ 303 でリダイレクトする。
URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。

[^1]: The same form again, with the failure shown: the login page reads both from the query.
[^2]: Signed in: set the OP session cookie and continue to the consent step.

## LoginMethods

機能が加えるログイン方法（Google でのログインなど）を、フォームの下に描画する。

ログイン方法が返した値は、`id` が同じ描画（`features/feature.ts` の `loginMethodViews`）に渡す。
描画のないログイン方法は表示しない。
