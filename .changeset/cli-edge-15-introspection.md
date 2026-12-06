---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、イントロスペクションエンドポイント（introspection の機能）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取り、応答の記述（`EndpointResponse`）を返す。`pipeline.ts` のブロックは名前付きの関数 `introspect(deps, request)` に移り、ルートは `dependenciesOf(c)` と `c.req.raw` を渡して、返った記述を `sendResponse()` でレスポンスにする。

- リクエストの値は、マッパー（`features/introspection/endpoints/introspection/request.ts` の `introspectionRequestOf()`、jwt-introspection-response の機能の `features/jwt-introspection-response/request.ts` の `introspectionJwtRequestOf()`）が Web 標準の `Request` から取り出す。`parseIntrospectionRequest(input)` は同期の関数になる。
- `authenticateIntrospectionClient(deps, params, authorization)` と `resolveIntrospectedToken(deps, params, authenticatedClientId)` は、使う依存を受け取る。
- `respondIntrospection(response)` と `respondIntrospectionError(error)` は、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。`IntrospectionEndpointResponse` は `EndpointResponse` と同じ型になる。
- jwt-introspection-response の機能の `signIntrospectionResponse(deps, input, introspection, authenticatedClientId)` は、`Accept` ヘッダーの値（`input.accept`）と、依存の `config` と `signingKeys` を受け取り、署名付きの JWT の記述を返す。

イントロスペクションエンドポイントは、ボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読む。イントロスペクションエンドポイントの前で自分のミドルウェアがボディを読むと、ボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `introspectionRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー）は変わらない。

`pipeline.ts` やイントロスペクションのステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
