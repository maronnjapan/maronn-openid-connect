---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、トークンエンドポイントのステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `token(deps, request, responseHeaders)` に移り、ルートは `dependenciesOf(c)`、`c.req.raw`、ハンドラーが持つ `responseHeaders` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`endpoints/token/request.ts` の `tokenRequestOf()`、DPoP の機能の `features/dpop/request.ts` の `dpopProofOf()`）が Web 標準の `Request` から取り出す。`parseTokenRequest(input)` は同期の関数になる。
- `respondToken(response)` と `respondTokenError(error)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。機能のグラントに応答するステップ（`dispatch-*`）は、`Response | undefined` の代わりに `EndpointResponse | undefined` を返す。
- DPoP の機能の `requireTokenDpopNonce(deps, input, responseHeaders)` は、次の nonce を `responseHeaders` の `DPoP-Nonce` に入れ、`nonce` を受け付けた時刻（`dpopNonceCheckedAt`）を返す。`verifyDpopTokenRequest(deps, input, tokenClient, dpopNonceCheckedAt)` はその時刻を引数で受け取る。トークンエンドポイントは、リクエストコンテキストに何も入れない。

トークンエンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読み、`Content-Type` を確かめる前に読む。トークンエンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `tokenRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` やトークンのステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
