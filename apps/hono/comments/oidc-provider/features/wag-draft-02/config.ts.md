## resolveWagDraft02IssuerKeys

一致した登録の issuer identifier について、署名を検証する鍵（JWK Set）を返す。

登録に `jwks` があればそれを、なければ `jwksUri` から取得した JWK Set を返す。
取得した JWK Set は、URL ごとに 300 秒のあいだキャッシュして使い回す。
鍵の場所は登録からだけ決め、アサーションの中身からは決めない（draft-02 §6.1 の MUST）。

次のときは `Error` を投げ、トークンエンドポイントは 500 の `server_error` で応答する。
アサーションをまだ評価していない、この OP の側の問題だからである。
- 登録に `jwks` も `jwksUri` もないとき
- `jwksUri` が `https` でないとき（`wagDraft02Config.allowInsecureIssuers` が true なら `http` も許す）
- 取得に失敗したとき、成功以外のステータスコードが返ったとき、JWK Set でないものが返ったとき

@throws {Error} 上のどれかに当たるとき
@spec WAG draft-02 §6.1
