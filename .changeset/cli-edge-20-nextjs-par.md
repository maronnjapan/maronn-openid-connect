---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードの PAR エンドポイント（`--enable par` の `app/(par)/par/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`pushAuthorizationRequest(deps, request, responseHeaders)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/features/par/endpoints/par/steps/` のステップを呼ぶ。これらのファイルと、`features/par/endpoints/par/request.ts`、`response.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。`POST` は `provider.ts` の `dependencies()` で依存を受け取り、どのレスポンスにも付けるヘッダー（`responseHeaders`）を用意して渡し、ステップが返す応答の記述を `toResponse()` でレスポンスにする。`endpoint.ts` のステップの並びも、ステップの `meta` と同じになる。

par の機能は、`features/par/dependencies.ts` で依存に `parStore` を足し、`feature.ts` の `context` のフックで入れる。

dpop の機能と一緒に生成したときの、PAR エンドポイントの dpop のブロックも同じ形になる。

- `features/dpop/par.ts` は無くなり、`requirePushedDpopNonce()` と `bindPushedDpopKey()` は、Hono などと同じ `features/dpop/steps/require-pushed-dpop-nonce.ts` と `bind-pushed-dpop-key.ts` に移る。次の nonce（`DPoP-Nonce`）は `responseHeaders` に入り、nonce を受け付けた時刻は `dpopNonceCheckedAt` として次のブロックに渡る。
- `server-nonce.ts` の `requireRequestDpopNonce()` と `dpopNonceCheckedAtOf()` は無くなる。`error-responses.ts` の `parEndpointRejectionOf(error)` は、`Response` ではなく応答の記述を返す。

`http.ts` の `setResponseHeader()` は無くなり、`withCors()` は CORS のヘッダーだけを付ける。生成した後のコードで `setResponseHeader()` を使っていたら、そのヘッダーを、`toResponse()` に渡す `responseHeaders` に入れるか、返すレスポンスに直接付ける。

署名鍵を読み込めないとき、PAR エンドポイントは、Hono などと同じく 503 の `server_error` で応答するようになる（今までは鍵を読まずに応答していた）。ボディを読めないリクエストには、Hono などと同じくキャッシュさせない 500 の `server_error`（JSON）で応答する（今までは Next.js の既定の 500 だった）。ほかの応答（ステータス、ボディ、`WWW-Authenticate`、`DPoP-Nonce`、キャッシュのヘッダー）は変わらない。生成した後で `par/route.ts` や `features/dpop/par.ts` を変えていたら、同じ変更を対応するステップに移す。
