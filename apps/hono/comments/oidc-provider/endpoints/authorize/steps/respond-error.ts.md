## authorizationErrorOutcome

ステップが投げた例外を、処理結果に変えて返す。

例外は、次のように結果に変える。
- `redirectUri` がある `AuthorizationError`: `state` と `iss` を付けたエラーの認可レスポンス（RFC 9207 §2）
- `redirectUri` が無い `AuthorizationError`: OP で応答するエラー
- それ以外の例外: `server_error`

`redirectUri` が無いのは、`redirect_uri` を確かめる前に投げたエラー（未知の `client_id`、登録されていない `redirect_uri`、フラグメントを含む `redirect_uri`）である（OIDC Core 1.0 §3.1.2.2）。

リクエストが機能のレスポンスモードを求めていたときは、エラーもそのモードで返す。
例えば JARM ではエラーのパラメータを一つの JWT に入れて署名し（JARM §2.1）、`form_post` のレスポンスモードではそれを HTML のフォームからブラウザに送らせる。
`response_mode` を読み取る前に投げたエラー（未知のクライアント、対応していない JWT のモードなど）では `responseMode` が `undefined` なので、そのエラーはレスポンスモードを使わずに返す。

[^1]: リダイレクトできないエラーは、リクエストの `redirect_uri` へリダイレクトせず、OP で応答する結果にする（OIDC Core 1.0 §3.1.2.2）。ルートのハンドラーは、`Accept: application/json` の呼び出し元には JSON の OAuth のエラーレスポンスで、ブラウザには OP のエラー画面で応答する。
