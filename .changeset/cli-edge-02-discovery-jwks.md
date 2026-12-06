---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、ディスカバリーと JWKS のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）を受け取り、応答の記述（`EndpointResponse`）を返す。`collectAdvertisedSigningKeys(deps)`、`buildDiscoveryMetadata(deps, input)`、`respondDiscovery(metadata)`、`collectPublishedKeys(deps)`、`respondJwks(jwks)` になる。`pipeline.ts` のブロックは名前付きの関数（`discovery()`、`publishJwks()`）に移り、ルートは `dependenciesOf(c)` で依存を取り出して、返った記述を `sendResponse()` でレスポンスにする。
`pipeline.ts` やステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。

ディスカバリーと JWKS の応答（ステータス、ボディ、`Cache-Control`、CORS のヘッダー）は変わらない。
