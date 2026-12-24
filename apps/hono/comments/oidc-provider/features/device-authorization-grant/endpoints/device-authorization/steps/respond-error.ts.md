## respondDeviceAuthorizationError

エラーに応じた OAuth のエラーレスポンスで応答する。

ボディは `error` と `error_description` を持つ JSON で、どの場合も `noStore()` でキャッシュを禁じる（RFC 6749 §5.2）。
エラーの種類ごとに、次のように応答する。
- `DeviceAuthorizationEndpointError`（ステップが決めた固定のレスポンス）: そのステータス、ヘッダー、ボディのまま返す。
- `DeviceAuthorizationError`（experimental パッケージが拒否したリクエスト）: 400 で返す。
- `TokenError`（core のクライアント認証の失敗）: そのステータス（`invalid_client` なら 401）で返し、`WWW-Authenticate` の値があればヘッダーに付ける。
- それ以外: 500 の `server_error` を返す。

@spec RFC 6749 §5.2
