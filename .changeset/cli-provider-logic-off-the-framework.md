---
'@maronn-openid-connect/cli': minor
---

生成する OP で、ステップとその下の関数が、フレームワークのコンテキスト（`c`）と Web 標準の `Request` / `Response` を受け取らない形にした。
フレームワークに触れるのは「縁」（ルーティング、ハンドラー、リクエストの値の取り出し、レスポンスの組み立て、画面の描画、依存の組み立て）だけになり、ステップはフレームワークなしで呼べる。
Hono、Express、Fastify、Next.js のどの生成物でも、ステップとその下のファイルは同じ内容になる。
Next.js 向けの生成物は、ファイルの配置が大きく変わる（下の「Next.js の生成物」）。

エンドポイントの応答は変わらない。変わるのは次の点である。

- **セッションのリゾルバ（`sessionResolver`）が受け取る値**。`resolve()` の引数が、`Request` から `SessionRequestInput`（`session.ts`。既定は `{ cookie: string | null }`）に変わる。独自のリゾルバを渡している場合は、`request.headers.get('Cookie')` の代わりに `input.cookie` を読む。Cookie 以外の値でセッションを探すときは、`declare module` で `SessionRequestInput` に項目を足し、その値を `Request` から取り出す関数を渡す。Hono、Express、Fastify では `createApp()` / `applyOidc()` の `customSessionRequestInputOf` オプションで、項目を足すと型の上で必須になる。Next.js では `_oidc-provider/provider.ts` の `customSessionRequestInputOf()` で、既定は空のオブジェクトを返し、項目を足すとその `return` が型検査で落ちる。`@maronn-openid-connect/core` は、型引数（`SessionResolver<TInput>`）を持つ版が要る。
- **機能の `context` フック**。リクエストコンテキスト（`c`）の代わりに、そこまでに組み立てた依存（`ProviderDependencies`）を受け取る。
- **本文を読む位置**。本文は `Request` から直接 1 回だけ読み、`Content-Type` で拒否するリクエストでも先に本文を読む（応答は変わらない）。Hono の `c.req.text()` のキャッシュを通らないので、OP の前段に本文を読むミドルウェアを置く構成では本文を読めなくなる。そのときは、縁のマッパー（`request.ts`）を `c.req` 経由のものに差し替える。
- **`POST /register`（`dynamic-client-registration`）のステップ**。ヘッダーで確かめる `[check-request-headers]`（メディアタイプと `Content-Length` の上限、RFC 7591 §3.1）が `[parse-request]` の前に加わる。本文を読む前に拒否する順序と応答は変わらない。`graph` の出力にステップが 1 つ増える。
- **Express と Fastify の `WebContext`**（`web/web-router.ts`）。縁が使わない Hono 互換のメソッド（`c.req.text()`、`c.req.parseBody()`、`c.text()`、`c.html()`、`c.redirect()`）が無くなる。残るのは `c.req.raw` / `method` / `url` / `header()` / `query()`、`c.json()`、`c.body()`、`c.header()`、`c.set()`、`c.get()` である。

生成コードの形（Hono、Express、Fastify）:

- `dependencies.ts` の `ProviderDependencies` が、設定、署名鍵、ストア、リゾルバなどの依存の型である。ステップは使う分だけを `Pick` で受け取り、`app.ts` の `setRequestContext()` が 1 つのオブジェクトに組み立てて、リクエストコンテキストの `provider` に置く。`c.get('config')` のような個別のキーは無くなる。ハンドラーは `endpoints/handler.ts` の `dependenciesOf(c)` で取り出す。
- リクエストの値は、縁のマッパー（pipeline の隣の `request.ts`、機能は `features/<id>/request.ts`）が `Request` から取り出し、ステップは取り出し済みの値の型（たとえば `TokenRequestInput`）を受け取る。
- ステップは `Response` を作らず、レスポンスの記述（`endpoints/response.ts` の `EndpointResponse`）を返す。`endpoints/handler.ts` の `sendResponse()` が、フレームワークのレスポンスにする。`DPoP-Nonce` は、ハンドラーが持つ `responseHeaders` にステップが書き、成功、失敗、途中で返す応答のどれにも付く。
- 縁だけが使う値（`customSessionRequestInputOf`）は `edge.ts` の `ProviderEdge` で、authorize のハンドラーだけが `edgeOf(c)` で取り出す。`storage` オプションに渡せる関数の型 `ProviderStoresFactory` は、`store.ts` から `edge.ts` に移る。
- step id と marker は、`[check-request-headers]` が加わるほかは変わらない。機能を外す・並べ替える（`--flow`）ときに、外したブロックだけが読んでいた引数（`request`、`responseHeaders`、`edge`）は、ブロックを持つ関数とその呼び出しから消える。

Next.js の生成物:

- **配置**。`_oidc-provider/endpoints/` と `_oidc-provider/features/<id>/` に、Hono の生成物と同じ内容のステップ（`steps/`）、マッパー（`request.ts`）、レスポンスの記述を置く。Route Handler（`route.ts`）は、同じファイルのブロックを持つ関数でステップを順に呼び、その隣の `endpoint.ts` がステップの並びを持つ。ログインと同意は、ページと Route Handler の両方が呼ぶ `login/pipeline.ts` と `consent/pipeline.ts` がステップを呼ぶ。Route Handler にブロックとして書いていた処理と、`features/<id>/authorize.ts`、`token.ts`、`grant.ts` などの Next.js だけのヘルパーは無くなる。
- **動いたファイル**。有効な機能の一覧は `_oidc-provider/features.ts` から `_oidc-provider/features/enabled.ts` へ、機能のフックの型は `_oidc-provider/feature.ts` から `_oidc-provider/features/feature.ts` へ、画面の HTML は `_oidc-provider/html.ts` から `_oidc-provider/pages/html.ts` へ移る。`_oidc-provider/app.ts`（オプションの型と依存の組み立て）、`dependencies.ts`、`session.ts`、`edge.ts`、`pages/` が加わり、`_oidc-provider/endpoint.ts`、`transaction.ts`、`authorize/response-mode.ts`、`userinfo/response.ts`、`login/session.ts`、`login/login-method.ts` は無くなる。`_oidc-provider/store.ts` からは、使っていなかった型 `ProviderStoresFactory` が消える。
- **`provider.ts`**。オプション（`options: OidcProviderOptions`）と実行環境の値（署名鍵、ストア、クライアント）を持ち、`dependencies()` がリクエストごとの依存（`ProviderDependencies`）を返す。Route Handler とページはそれをステップへ渡し、`_oidc-provider/` の下のステップは `provider.ts` を import しない。`provider.ts` を書き換えていた場合は、新しい `provider.ts` に設定を移す。
- **レスポンス**。ステップが返したレスポンスの記述を、`http.ts` の `toResponse()` が `Response` にする。`DPoP-Nonce` は、Route Handler が持つ `responseHeaders` にステップが書く（`setResponseHeader()` は無くなる）。CORS は今までどおり `withCors()` が付ける。
- **署名鍵を読み込めないとき**。どのエンドポイントも、ステップを呼ぶ前に止まる。Route Handler は 503 の `server_error` で応答し、ログインと同意のページはエラー画面を描く。これまでは、署名鍵を使うエンドポイントだけが止まっていた。`POST /register` は、メディアタイプと長さを確かめる前に 503 を返す。
- **エラー画面の文言とフォームの値**。ログイン、同意、トランザクションのエラーで `/oidc-error` へ移すときの `error_description` は、共有のステップが返すもの（Hono の生成物と同じ）になる。フォームの隠しフィールドの `transaction_id` が繰り返されたときは、最後の値を読む。
- **環境変数**。`OIDC_DPOP_NONCE_SECRET` は `_oidc-provider/features/dpop/feature.ts` が、Google ログインの設定（`readGoogleLoginConfig()`）は `_oidc-provider/features/google-login/feature.ts` が読む。変数の名前と意味は変わらない。
- **`--flow`**。`maronn-oidc generate nextjs --flow <file>` が、ステップの並べ替えと取り外しを生成コードに反映する。これまでは、Next.js でステップを変えたフロー文書を拒否していた。
- **`graph` と `explain`**。`maronn-oidc graph nextjs --format json` は、ステップの `module` にステップのファイル（`_oidc-provider/endpoints/token/steps/parse-request.ts` など）を、`functionId` にそのステップの関数を出す。ログインと同意のエンドポイントの `module` は `login/pipeline.ts` と `consent/pipeline.ts` になる。`explain nextjs` も、ステップの関数を Next.js のツリーのパスで示す。
