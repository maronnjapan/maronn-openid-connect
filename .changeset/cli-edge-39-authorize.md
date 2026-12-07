---
'@maronn-openid-connect/cli': minor
---

Hono、Express、Fastify の生成コードで、認可エンドポイント（`GET` / `POST /authorize`）が、リクエストコンテキスト `c` の代わりに依存と、リクエストから取り出した値を受け取る。`processAuthorizationRequest(deps, request, edge)` は、依存（`ProviderDependencies`）、`Request`、縁だけが使う利用者の関数（`ProviderEdge`）を受け取る。認可エンドポイントのステップと、そこから呼ぶ機能のステップ（PAR、Request Object、JARM）と `respond()`（インプリシットフローとハイブリッドフローの `response_type`）も、`c` の代わりに依存を受け取る。リクエストの値は、マッパー（新しいファイル `endpoints/authorize/request.ts`）が取り出す。`authorizationHttpRequestOf()` は HTTP メソッド、URL、`Content-Type` ヘッダー、`POST` のボディを、`sessionRequestInputOf()` は OP のセッションを探す値を取り出す。`parseAuthorizationRequest()` は、取り出した値（`AuthorizationHttpRequestInput`）を受け取る同期の関数になる。

OP のセッションを探す `sessionResolver` は、`Request` の代わりに、リクエストから取り出した値（新しいファイル `session.ts` の `SessionRequestInput`）を受け取る。既定の値は `Cookie` ヘッダーの値（`cookie`）だけで、既定のリゾルバは今までどおり、その `session_id` が指すセッションを返す。

- `createApp()` / `applyOidc()` に独自の `sessionResolver` を渡している場合は、`Request` の `Cookie` ヘッダーの代わりに `input.cookie` を読むように書き換える。
- `Cookie` ヘッダーのほかの値でもセッションを探すときは、`declare module` で `SessionRequestInput` に項目を足し、その値を `Request` から取り出す関数を新しいオプション `customSessionRequestInputOf` に渡す。項目を足したのにこのオプションを渡さなければ、`createApp()` / `applyOidc()` の呼び出しが型検査で落ちる。そのため、`createApp()` と `setRequestContext()` は `OidcProviderOptions` に代えて `CreateAppOptions` を受け取り、`ApplyOidcOptions` も同じ型になる。
- `customSessionRequestInputOf` は、`prompt=none` のブロックと SSO のブロックがそれぞれ呼ぶので、`prompt=none` でないリクエストでは 2 回呼ばれる。リクエストから値を取り出して返すだけにし、ボディを読まず、例外を投げない。投げると、クライアントへのエラーレスポンスではなく、OP 上の 500 の `server_error` で応答する。
- 取り出す関数は、新しいファイル `edge.ts` の `ProviderEdge` に入る。`Request` を受け取る関数なので、ステップに渡す依存には入れない。`setRequestContext()` が依存の隣に入れ、認可エンドポイントが `edgeOf()`（`endpoints/handler.ts`）で読む。
- 依存の型が `sessionResolver` と `consentResolver` を必ず持つので、`prompt=none` と SSO のステップから、リゾルバが無いときの分岐を消す。`createApp()` はどちらも既定のリゾルバで埋めるので、この分岐には届かなかった。

認可エンドポイントは、`POST` のボディを Hono の `c.req.text()` のキャッシュを通さず、`Request` から一度だけ読み、`Content-Type` を確かめる前に読む。認可エンドポイントの前で自分のミドルウェアがボディを読むと、`POST /authorize` はボディを読めないので 500 の `server_error` で応答する。そのときは、読んだボディを返すよう `authorizationHttpRequestOf()` を書き換える。ほかの応答（ステータス、ボディ、ヘッダー、リダイレクト）は変わらない。

`generate` は、取り除いたブロックだけが使っていた名前を、まだ使う名前と同じ import に並んでいても、その import から消す。フロー文書（`--flow`）で `prompt=none` と SSO のブロックを外すと、マッパーの `sessionRequestInputOf` だけが使われなくなるためである。

Next.js の生成コードでも、`_oidc-provider/resolvers.ts` の `sessionResolver` は `SessionRequestInput`（新しいファイル `_oidc-provider/session.ts`）を受け取り、`authorize/route.ts` が `Cookie` ヘッダーの値を渡す。`resolvers.ts` の `sessionResolver` を書き換えている場合は、`input.cookie` を読むように直す。

生成コードは、`SessionResolver` の型引数を持つ core 0.13.0 以降を使う。`pipeline.ts`、`page.ts`、認可エンドポイントのステップ、`resolvers.ts`、`app.ts` に手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
