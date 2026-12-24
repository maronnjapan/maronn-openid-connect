## defaultIdJagActorTokenResolver

ID トークンの actor_token を検証し、ほかの種類なら null を返す。

## resolveTrustedIdentityProviders

信頼する ID プロバイダと、その検証用の鍵を返す。

`idJagConfig.trustedIdentityProviders` の項目ごとに、`jwks` があればそれを、なければ `jwksUri` から取得した JWKS を、その ID プロバイダの ID-JAG を検証する鍵として返す。
取得した JWKS は、300 秒のあいだキャッシュして使い回す。
`jwks` も `jwksUri` もない項目は、一覧から除く。
取得に失敗したときや、成功以外のステータスコードが返ったときは例外を投げ、トークンエンドポイントは 500 の `server_error` で応答する。

@spec ID-JAG draft §4.3

[^1]: `jwks` も `jwksUri` もない項目は何も検証できないので、一覧から除く。その発行者のアサーションは、信頼しない発行者のものとして、固定の説明で拒否される。
[^2]: `jwksUri` から JWKS を取得し、失敗したら例外をそのまま投げる（トークンエンドポイントが `server_error` で応答する）。アサーションはまだ評価していないので、`server_error` が実態に合う。`invalid_grant` にすると、この OP 側の障害をクライアントの誤りとして伝えてしまう。
