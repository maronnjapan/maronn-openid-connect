---
'@maronn-openid-connect/cli': minor
---

Hono、Express、Fastify 向けに生成する OP で、ステップとその下の関数が、フレームワークのコンテキスト（`c`）と Web 標準の `Request` / `Response` を受け取らない形にした。
フレームワークに触れるのは「縁」（ルーティング、ハンドラー、リクエストの値の取り出し、レスポンスの組み立て、画面の描画、依存の組み立て）だけになり、ステップはフレームワークなしで呼べる。
Next.js 向けの生成物は、Route Handler の中身はこの版では変わらず、セッションのリゾルバが受け取る値だけが同じ形に変わる（下の 1 点目）。`_oidc-provider/store.ts` からは、使っていなかった型 `ProviderStoresFactory` が消える。

エンドポイントの応答は変わらない。変わるのは次の点である。

- **セッションのリゾルバ（`sessionResolver`）が受け取る値**。`resolve()` の引数が、`Request` から `SessionRequestInput`（`session.ts`。既定は `{ cookie: string | null }`）に変わる。独自のリゾルバを渡している場合は、`request.headers.get('Cookie')` の代わりに `input.cookie` を読む。Cookie 以外の値でセッションを探すときは、`declare module` で `SessionRequestInput` に項目を足し、その値を `Request` から取り出す関数を渡す。Hono、Express、Fastify では `createApp()` / `applyOidc()` の `customSessionRequestInputOf` オプションで、項目を足すと型の上で必須になる。Next.js では `_oidc-provider/provider.ts` の `customSessionRequestInputOf()` で、既定は空のオブジェクトを返し、項目を足すとその `return` が型検査で落ちる。Next.js の生成物には `_oidc-provider/session.ts` と `_oidc-provider/edge.ts` が加わり、`authorize/route.ts` はリゾルバに `Request` を渡さなくなる。`@maronn-openid-connect/core` は、型引数（`SessionResolver<TInput>`）を持つ版が要る。
- **機能の `context` フック**。リクエストコンテキスト（`c`）の代わりに、そこまでに組み立てた依存（`ProviderDependencies`）を受け取る。
- **本文を読む位置**。本文は `Request` から直接 1 回だけ読み、`Content-Type` で拒否するリクエストでも先に本文を読む（応答は変わらない）。Hono の `c.req.text()` のキャッシュを通らないので、OP の前段に本文を読むミドルウェアを置く構成では本文を読めなくなる。そのときは、縁のマッパー（`request.ts`）を `c.req` 経由のものに差し替える。
- **`POST /register`（`dynamic-client-registration`）のステップ**。ヘッダーで確かめる `[check-request-headers]`（メディアタイプと `Content-Length` の上限、RFC 7591 §3.1）が `[parse-request]` の前に加わる。本文を読む前に拒否する順序と応答は変わらない。`graph` の出力にステップが 1 つ増える。
- **Express と Fastify の `WebContext`**（`web/web-router.ts`）。縁が使わない Hono 互換のメソッド（`c.req.text()`、`c.req.parseBody()`、`c.text()`、`c.html()`、`c.redirect()`）が無くなる。残るのは `c.req.raw` / `method` / `url` / `header()` / `query()`、`c.json()`、`c.body()`、`c.header()`、`c.set()`、`c.get()` である。

生成コードの形:

- `dependencies.ts` の `ProviderDependencies` が、設定、署名鍵、ストア、リゾルバなどの依存の型である。ステップは使う分だけを `Pick` で受け取り、`app.ts` の `setRequestContext()` が 1 つのオブジェクトに組み立てて、リクエストコンテキストの `provider` に置く。`c.get('config')` のような個別のキーは無くなる。ハンドラーは `endpoints/handler.ts` の `dependenciesOf(c)` で取り出す。
- リクエストの値は、縁のマッパー（pipeline の隣の `request.ts`、機能は `features/<id>/request.ts`）が `Request` から取り出し、ステップは取り出し済みの値の型（たとえば `TokenRequestInput`）を受け取る。
- ステップは `Response` を作らず、レスポンスの記述（`endpoints/response.ts` の `EndpointResponse`）を返す。`endpoints/handler.ts` の `sendResponse()` が、フレームワークのレスポンスにする。`DPoP-Nonce` は、ハンドラーが持つ `responseHeaders` にステップが書き、成功、失敗、途中で返す応答のどれにも付く。
- 縁だけが使う値（`customSessionRequestInputOf`）は `edge.ts` の `ProviderEdge` で、authorize のハンドラーだけが `edgeOf(c)` で取り出す。`storage` オプションに渡せる関数の型 `ProviderStoresFactory` は、`store.ts` から `edge.ts` に移る。
- step id と marker は、`[check-request-headers]` が加わるほかは変わらない。機能を外す・並べ替える（`--flow`）ときに、外したブロックだけが読んでいた引数（`request`、`responseHeaders`、`edge`）は、ブロックを持つ関数とその呼び出しから消える。
