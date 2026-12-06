---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、バックチャネル認証エンドポイント（`--enable ciba` の `/backchannel_authentication`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `backchannelAuthentication(deps, request)` に移り、ルートは `dependenciesOf(c)` と `c.req.raw` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`features/ciba/endpoints/backchannel-authentication/request.ts` の `backchannelAuthenticationRequestOf()`）が Web 標準の `Request` から取り出す。`parseBackchannelAuthenticationRequest(input)` は同期の関数になる。
- `authenticateCibaClient(deps, params, authorization)` と `createBackchannelAuthenticationRequest(deps, params, client)` は、使う依存を受け取る。`login_hint` のユーザーを探す処理は、依存の `cibaUserResolver` である（`createApp()` か `applyOidc()` に渡した `cibaUserResolver` は、今までどおり使われる）。
- `respondBackchannelAuthentication(response)` と `respondBackchannelAuthenticationError(error)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。`response.ts` の `noStore(response)` は、ヘッダーを設定する代わりに、記述にそのヘッダーを足して返す。`BackchannelAuthenticationEndpointResponse` は `EndpointResponse` と同じ型になる。

バックチャネル認証エンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。バックチャネル認証エンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `backchannelAuthenticationRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` やバックチャネル認証のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
