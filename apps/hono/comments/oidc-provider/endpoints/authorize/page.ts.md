## screenUrl

OP の画面（`/login` か `/consent`）の URL を返す。

Include the random transaction ID in the URL; the screen requires it to match the cookie.

URL はリクエストの URL ではなく `config.issuer` から作る。
実行環境によってはリクエストの URL を `Host` ヘッダーから求めるので、リクエストの URL から作ると、送信者がリダイレクト先のオリジンを選べてしまう（RFC 9700 §2.1 は、信頼できる URI にだけリダイレクトするよう求めている）。
OP 自身を指す URL は、公開している `issuer` を基準にする（OIDC Discovery 1.0 §3）。
画面のパスは絶対パスなので、`issuer` がパスを含んでいても、使うのはそのオリジンだけである。
そのため、生成されたルートは、オリジンの下のパスに組み込む構成に対応していない。

## respond

パイプラインの結果を HTTP レスポンスにして返す。

結果の種類（`outcome.kind`）ごとに、次のように応答する。
- `bad_request`: 400 の JSON で OAuth のエラーレスポンスを返す。
- `authorization_response`: 認可レスポンスでクライアントに応答する（302 のリダイレクトか、`form_post` のフォーム）。結果に Cookie があれば付ける。
- `login` と `consent`: 結果に入っているトランザクションの Cookie を付けて、ログイン画面か同意画面へ 302 でリダイレクトする。
- `error`: `Accept` ヘッダーが `application/json` を含めば 400 の JSON で、そうでなければ OP のエラー画面（400 の HTML）で応答する。
- `response`: `steps.config.ts` の関数が返した応答を、そのまま返す。
- それ以外（`server_error`）: 500 の JSON で `server_error` を返す。

[^1]: リクエストの形式の誤り（`POST` の `Content-Type` の誤り、パラメータの重複、`client_id` の欠落）には、400 の JSON で OAuth のエラーレスポンスを返す。まだトランザクションが無く、画面に表示するものが無いためである。
[^2]: 認可コードかリダイレクトできるエラーを、リクエストが求めたレスポンスモードでクライアントへ返す。機能が成功の認可レスポンスに足した Cookie（Session Management のブラウザ状態など）も付ける。
[^3]: リダイレクトできないエラー（未知の `client_id`、登録されていない `redirect_uri`、フラグメントを含む `redirect_uri`、対応するリクエストが見つからない `request_uri`）は、クライアントへ返さず OP で応答する（OIDC Core 1.0 §3.1.2.2）。`Accept` ヘッダーで JSON を求めるプログラムの呼び出し元には 400 の JSON で OAuth のエラーレスポンスを返し、ブラウザには OP のエラー画面を返す。OIDF の適合性テストの `oidcc-ensure-registered-redirect-uri` は、このエラー画面のスクリーンショットを撮る。

## handleAuthorizationRequest

認可リクエストを処理し、結果を HTTP レスポンスにして返す。
