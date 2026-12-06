---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、UserInfo エンドポイントのステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `userinfo(deps, request, responseHeaders)` に移り、`GET` と `POST` のルートは `dependenciesOf(c)`、`c.req.raw`、ハンドラーが持つ `responseHeaders` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`endpoints/userinfo/request.ts` の `userInfoRequestOf()`、DPoP の機能の `features/dpop/request.ts` の `dpopProofOf()`）が Web 標準の `Request` から取り出す。Bearer のブロックと DPoP の機能のブロックが同じボディを見るので、ボディはブロックの前で一度だけ読む。`parseUserInfoRequest(input)` は同期の関数になる。
- `resolveUserInfoToken(deps, accessToken)`、`resolveUserInfoResponseClaims(deps, tokenInfo)`、`buildUserInfoResponse(deps, tokenInfo, claims)` は、使う依存を受け取る。
- `respondUserInfo(response)` と `respondUserInfoError(error, challenges)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。`UserInfoEndpointResponse` は `EndpointResponse` と同じ型になる。
- DPoP の機能の `readDpopUserInfoRequest(deps, input, proof, challenges, responseHeaders)` は、マッパーの値と `DPoP` ヘッダーの値を受け取る。`provideDpopNonce(deps, server, responseHeaders)` は、保護されたリソースの次の nonce を、`c.header()` の代わりに `responseHeaders` の `DPoP-Nonce` に入れる。UserInfo エンドポイントは、リクエストコンテキストに何も入れない。

UserInfo エンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。UserInfo エンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので、フォームの POST にはチャレンジの付かない 400 の `invalid_request` で応答する。そのときは、読んだボディを返すよう `userInfoRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` や UserInfo のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
