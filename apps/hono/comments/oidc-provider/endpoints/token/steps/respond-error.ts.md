## respondTokenError

ステップの失敗に、OAuth のエラーレスポンスで応答する。

投げられた値によって、次のように応答する。
- `TokenEndpointError`: ステップが決めたレスポンス（400 の不正なリクエスト、500 のサーバーの設定の誤り、機能が扱うグラントのエラー）をそのまま返す。
- `TokenError`: そのステータスコード（`invalid_client` は 401、ほかは 400）と `error`、`error_description` で応答し、401 のときは `WWW-Authenticate` ヘッダーを付ける。
- それ以外: 500 の `server_error` で応答する。

どのレスポンスにも `Cache-Control: no-store` を付ける。

@spec RFC 6749 §5.2
@spec RFC 6750 §3
@spec OAuth 2.1 §5.2

[^1]: ステップがレスポンス全体を決めたエラー（不正なリクエスト、サーバーの設定の誤り、機能が扱うグラントのエラー）には、そのレスポンスをそのまま返す。
[^2]: 401 のレスポンスには `WWW-Authenticate` ヘッダーを付ける（RFC 6750 §3、OAuth 2.1 §5.2）。
[^3]: それ以外のエラーには 500 の `server_error` で応答し、このレスポンスもキャッシュさせない（RFC 6749 §5.2）。
