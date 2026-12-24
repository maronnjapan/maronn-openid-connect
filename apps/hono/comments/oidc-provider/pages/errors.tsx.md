## renderErrorPage

OP のエラー画面の HTML で応答する。

ビューの `errorPage` に `params` を渡して描画する。
`params.statusCode` は、レスポンスのステータスコードであり、ビューが受け取る値でもある。
そのため、独自のビューでもステータスコードを表示でき、ステータスコードと表示する内容が食い違わない（ロックアウトの画面は 429、ブラウザのバインディングを確かめられなかった画面は 403 で応答する）。

## renderAuthorizationErrorPage

リダイレクトできない認可エラーを 400 の画面で返す。

登録されていない `client_id`、登録されていない `redirect_uri`、フラグメントを含む `redirect_uri` では、OP が信頼してよいリダイレクト先がない。
そのため、エラーはクライアントへリダイレクトせず、OP の画面に表示しなければならない（RFC 6749 §4.1.2.1 の MUST）。
`renderErrorPage()` で、エラーのビューを 400 の HTML のレスポンスにして返す。

@spec OIDC Core 1.0 §3.1.2.2
