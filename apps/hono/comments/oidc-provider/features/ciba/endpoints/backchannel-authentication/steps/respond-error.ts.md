## respondBackchannelAuthenticationError

エラーに応じた OAuth のエラーレスポンスで応答する。

ボディは `error` と `error_description` を持つ JSON で、どの場合も `noStore()` でキャッシュを禁じる（CIBA §13、RFC 6749 §5.2）。
エラーの種類ごとに、次のように応答する。
- `BackchannelAuthenticationEndpointError`（ステップが決めた固定のレスポンス）: そのステータス、ヘッダー、ボディのまま返す。
- `BackchannelAuthenticationError`（CIBA の検証で拒否したリクエスト）: 400 で返す。
- `TokenError`（core のクライアント認証の失敗）: そのステータス（`invalid_client` なら 401）で返し、`WWW-Authenticate` の値があればヘッダーに付ける。
- それ以外: 500 の `server_error` を返す。

@spec CIBA Core 1.0 §13
@spec RFC 6749 §5.2
