---
'@maronn-openid-connect/cli': minor
---

Next.js の生成コードの `_oidc-provider/provider.ts` から、どこからも使われなくなった `accessTokenIssuer` と `selectIdTokenSigningKey()` を消す。アクセストークンを発行するコード（トークンエンドポイントと各機能の grant のステップ、implicit / hybrid フローの `tokens.ts`）は、設定の `accessTokenFormat` からリクエストごとに発行の方式を選び、ID トークンの署名鍵は、依存の `idTokenSigningKeys` から core の `selectSigningKeyByAlg()` で選ぶ。生成コードの振る舞いは変わらない。生成した後のコードでこの 2 つを使っていたら、同じ選び方に書き換える。
