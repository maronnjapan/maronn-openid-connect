## respondRevocationError

ステップの失敗に、OAuth のエラーレスポンスで応答する。

投げられた値によって、次のように応答する。
- `RevocationEndpointError`: ステップが決めたレスポンス（400 の不正なリクエスト）を、そのヘッダーとともにそのまま返す。
- `TokenError` と `RevocationError`: そのステータスコード（`invalid_client` は 401、ほかは 400）と `error`、`error_description` で応答し、401 のときは `WWW-Authenticate` ヘッダーを付ける。
- それ以外: 500 の `server_error` で応答する。

どのレスポンスにも `Cache-Control: no-store` を付ける。

@spec RFC 7009 §2.2.1
@spec RFC 6749 §5.2
