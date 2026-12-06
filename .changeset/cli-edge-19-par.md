---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、PAR エンドポイント（`--enable par`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `pushAuthorizationRequest(deps, request, responseHeaders)` に移る。ルートは、どのレスポンスにも付けるヘッダー（`responseHeaders`）を用意して `dependenciesOf(c)` と `c.req.raw` と一緒に渡し、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`features/par/endpoints/par/request.ts` の `pushedAuthorizationRequestOf()`）が Web 標準の `Request` から取り出す。`parsePushedAuthorizationRequest(input)` は同期の関数になる。
- `authenticatePushingClient(deps, params, authorization)`、`validatePushedRequest(deps, pushedParams)`、`storePushedRequest(deps, clientId, pushedParams)` は、使う依存を受け取る。
- `respondPar(response)` と `respondParError(error)` は、`Cache-Control: no-cache, no-store` と `Pragma: no-cache` を付けた記述を返す。`ParEndpointResponse` は `EndpointResponse` と同じ型になる。

dpop の機能と一緒に生成したときの、PAR エンドポイントの dpop のブロックも同じ形になる。

- `requirePushedDpopNonce(deps, dpopProofOf(request), responseHeaders)` は、次の nonce（`DPoP-Nonce`）をリクエストコンテキストではなく `responseHeaders` に入れ、nonce を受け付けた時刻を `dpopNonceCheckedAt` として返す。`bindPushedDpopKey(deps, dpopProofOf(request), pushedParams, dpopNonceCheckedAt)` は、その時刻で DPoP proof の `nonce` を確かめる。その時刻をリクエストコンテキストから読む `server-nonce.ts` の `dpopNonceCheckedAtOf()` は無くなる。
- 二つのブロックが拒否するときの `dpopNonceRejection` と `dpopRejection` は、`Response` ではなく応答の記述になる。`error-responses.ts` の `parEndpointRejectionOf(error)` は、コンテキストを受け取らず、その記述を返す。

PAR エンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。PAR エンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `pushedAuthorizationRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` や PAR のステップ、dpop の機能の PAR のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
