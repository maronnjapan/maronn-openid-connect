---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、クライアント登録エンドポイント（`--enable dynamic-client-registration` の `/register`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `registerClient(deps, request)` に移り、ルートは `dependenciesOf(c)` と `c.req.raw` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- ステップ `[check-request-headers]`（`steps/check-request-headers.ts` の `checkRegistrationRequestHeaders(deps, input)`）を足す。`Content-Type` が `application/json` でないリクエストと、`Content-Length` が `maxRegistrationBodyBytes` を超えるリクエストを拒否する処理は、`parseRegistrationRequest()` からこのステップに移る。ボディを読む前に拒否する順序と、応答は変わらない。`maronn-oidc graph` と生成コードの marker にも、このステップが出る。
- リクエストの値は、マッパー（`features/dynamic-client-registration/endpoints/register/request.ts`）が Web 標準の `Request` から取り出す。`initialAccessTokenOf()` は `Authorization`、`registrationHeadersOf()` は `Content-Type` と `Content-Length` を取り出し、`registrationBodyOf()` は `[parse-request]` のブロックでボディを読む。`parseRegistrationRequest(deps, input)` は同期の関数になり、読んだボディを受け取る。
- `verifyRegistrationAccess(deps, input)`、`resolveRegistrationMetadata(deps, registration)`、`validateRegistrationMetadata(deps, metadata)`、`storeRegisteredClient(deps, client)` は、使う依存（`dynamicClientRegistrationConfig`、`dynamicClientStore`、`config`、ID トークンと UserInfo の署名鍵）を受け取る。
- `respondRegistration(client)` と `respondRegistrationError(error)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。`response.ts` の `sendRegistrationResponse()` は、記述にそのヘッダーを足して返す `noStore(response)` に代わる。`RegistrationEndpointResponse` は `EndpointResponse` と同じ型になり、ボディのない応答（401）は `body: null` の代わりに `body` を持たない。
- dpop の機能のブロックが呼ぶ `registerDpopClientMetadata(metadata, client)`（`features/dpop/steps/validate-dpop-client-metadata.ts`）は `c` を受け取らなくなり、`dpopRejection` は `Response` の代わりに記述になる。

クライアント登録エンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。クライアント登録エンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `registrationBodyOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

Next.js の生成コードの `app/(dynamic-client-registration)/register/route.ts` でも、ヘッダーで拒否する処理が `[check-request-headers]` のブロックに分かれ、`endpoint.ts` のステップに足される。応答は変わらない。

`--flow` のファイルで `/register` のステップを並べている場合は、`check-request-headers` を `parse-request` の前に足す（足さないと、このステップを外せないというエラーになる）。`pipeline.ts` やクライアント登録のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
