---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、失効エンドポイント（revocation の機能）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `revoke(deps, request)` に移り、ルートは `dependenciesOf(c)` と `c.req.raw` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`features/revocation/endpoints/revocation/request.ts` の `revocationRequestOf()`）が Web 標準の `Request` から取り出す。`parseRevocationRequest(input)` は同期の関数になる。
- `authenticateRevocationClient(deps, params, authorization)`、`resolveRevocationTokenTarget(deps, params, authenticatedClientId)`、`revokeToken(deps, token, resolved, authenticatedClientId)` は、使う依存を受け取る。
- `respondRevocation()` と `respondRevocationError(error)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。`response.ts` の `noStore(response)` は、ヘッダーを設定する代わりに、記述にそのヘッダーを足して返す。`RevocationEndpointResponse` は `EndpointResponse` と同じ型になる。

失効エンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。失効エンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `revocationRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` や失効のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
