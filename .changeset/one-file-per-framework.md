---
'@maronn-openid-connect/cli': minor
---

生成する OP のうち、フレームワークに依存するファイルを 1 つにした。Hono は `hono.ts`、Express は `express.ts`、Fastify は `fastify.ts`、Next.js は `_oidc-provider/nextjs.ts` である。

このファイルに書いてあるのは、パスの登録、リクエストを OP が受け取る値にする変換、OP が返した値をフレームワークのレスポンスにする変換だけである。
受け渡す値の型は `http.ts` の `ProviderRequest`（`method`、`query`、`headers`、`readBody()`、`env`）と `ProviderResponse`（`status`、`headers`、`cookies`、`body`）で、フレームワークの型も Fetch API の `Request` / `Response` も含まない。
CORS、受け付けない HTTP メソッドへの 405、署名鍵を使えないときの 503、エンドポイントの処理、画面の描画は、フレームワークを import しないファイルが受け持つ。別のフレームワークへ移すときは、このファイルだけを書き直す。

以前の CLI で生成した OP を新しい CLI で生成し直すときは、次の変更に合わせる。

- **破壊的変更：起動ファイルの import（Hono、Express、Fastify）**：`applyOidc()` は `apply.ts` から、フレームワークの名前のファイルに移った。`./oidc-provider/apply.js` の import を、`./oidc-provider/hono.js`（`express.js`、`fastify.js`）に変える。`setup` を使っているときは、`setup --update` がこの import を書き換える。
- **破壊的変更：`createApp()` を削除**：Hono のアプリを返す `createApp()` は無くなった。OP だけのアプリは、`const app = new Hono(); applyOidc(app, options);` で作る。フレームワークのファイルを自分で書くときは、`app.ts` の `createProvider(options)` を呼ぶ。返り値の `routes` がパスの一覧で、`handle(route, request)` が `ProviderRequest` を受け取り、`ProviderResponse` を返す。`corsOrigins` オプションの型 `CorsOrigins` は `app.ts` から `cors.ts` に移り、`providerRoutes()`、`setRequestContext()`、`createCorsMiddleware()` は無くなった。
- **破壊的変更：`createDatabase()` と、`storage` オプションに渡す関数の引数**：Hono の `Context` の代わりに、`ProviderRequest`（`http.ts`。`env` には Hono の `c.env` が入る）を受け取る。`c.env.DB` のようにバインディングを読むコードは、そのまま動く。`c.req`、`c.get()`、`c.var`、`c.executionCtx` は使えない。`c.req.header('x-tenant')` は `request.headers['x-tenant']`（名前は小文字）に、クエリは `new URLSearchParams(request.query)` に変える。`db/instance.ts` は CLI が上書きせず、直さなくても型検査は通るので、`c.req` を読んでいないかを確かめる。
- **破壊的変更：画面を描く関数の引数（Hono、Express、Fastify）**：`renderErrorPage()` や `page.tsx` の `render*Page()` は、Hono の `c` の代わりに `views` を受け取る。ログイン手段の `LoginMethodView.render()` の第 1 引数も `views` になった。
- **破壊的変更：ハンドラーの形（Hono、Express、Fastify）**：`pipeline.ts` と `page.tsx` は、Hono のルーター（`tokenApp` など）の代わりに、パス、HTTP メソッドごとのハンドラー、CORS の種類を持つルート（`tokenRoute` など）を export する。ハンドラーは `c` の代わりに `{ deps, request, edge }`（画面は `views` も）を受け取り、`ProviderResponse` を返す。機能の `routes` フックも、このルートを並べる（型は `FeatureRoute` の代わりに、`endpoints/handler.ts` の `ProviderRoute`）。Express と Fastify の `web-router.ts` と、Fetch API の値に変換していた関数は無くなった。
- **破壊的変更：`Request` と `Response` を受け渡さない**：`customSessionRequestInputOf()` と、`request.ts` の関数は、`Request` の代わりに `ProviderRequest` を受け取る。`request.headers.get('authorization')` は `request.headers['authorization']` に変える。`page.tsx` の `render*Page()` は `Promise<ProviderResponse>` を返すので、自分で作った `Response` を返していたときは、`{ status, headers, cookies, body }` を返すように直す。`renderView()` も `Promise<ProviderResponse>` を返すので、`withCookies(await renderView(…), cookies)` のように `await` する。`renderView()` の `headers` に渡せるのは、名前と値のオブジェクトだけである。`withCookies()` と `redirectWithCookies()` は `ProviderResponse` を返す。core の `SessionResolver` と `resolvePromptNoneSession()` の型引数は、`Request` の既定が無くなり、必須になった。
- **破壊的変更：Next.js のファイルの配置**：`route.ts` と `page.tsx` は、エンドポイントを `routeHandlers()` か `pageComponent()` に渡す数行だけになった。ステップを呼ぶブロックと画面は、`_oidc-provider/endpoints/<名前>/`（機能のものは `_oidc-provider/features/<機能名>/endpoints/<名前>/`）の `pipeline.ts`、`pages.ts(x)`、`screens.ts` に移った。`endpoint.ts` も同じ場所に移り、`_oidc-provider/pages/page-request.ts` は無くなった。`_oidc-provider/http.ts` は、CORS とレスポンスの関数を書いたファイルから、`ProviderRequest` と `ProviderResponse` を書いたファイルに変わった。CORS の方針（`clientCors`、`publicCors`）は `_oidc-provider/cors.ts` の `corsPolicyOf()` に移り、`corsPreflight()` と `withCors()` は無くなった。`http.ts` を直していたときは、その変更を `cors.ts` に移し、`http.ts` を消してから `--update` をもう一度実行する。`route.ts` や `page.tsx` を直していたときは、その変更を移った先のファイルに入れる。ログイン手段の `LoginMethodView.render()` は、第 2 引数で、`next/script` の `Script` を持つオブジェクトを受け取る（`render(display, { Script })`）。
- **もう生成しないファイルを示す**：前に生成したファイルのうち、いまの版やオプションでは生成しないものが残っていれば、`generate` と `setup` は、`--update` でも `--force` でも、最後に一覧で示す（`--dry-run` では `Would leave:`）。そのファイルは消さず、利用者が消すまで、実行するたびに示す。上の変更で無くなったファイルが残っていると型検査に落ちるので、加えた変更を新しいファイルへ移してから消す。
- **振る舞いの変更（Express）**：パスの照合を Express に任せるようにした。Express の既定では大文字と小文字、末尾のスラッシュを区別しないので、これまで 404 だった `/TOKEN` や `/device/login/` も、`/token` や `/device/login` と同じ応答になる。OP が知らないパスの 404 のボディは、Express の標準のものになる。
- **振る舞いの変更（フォーム）**：画面のフォームは `application/x-www-form-urlencoded` だけを読む。生成した画面はこの形式で送るので、`multipart/form-data` で送る画面を自分で作ったときだけ、直す必要がある。
- **振る舞いの変更（Fastify）**：アプリに非同期の `onSend` フックがあるときに、OP の応答を二度送ろうとして `Reply was already sent` がログに残る問題を直した。
- **振る舞いの変更（Hono、Express、Fastify）**：`/device/unknown` のような、OP に登録していない下位のパスには、OP ではなくアプリが応答する。署名鍵を使えないときも、503 ではなくアプリの 404 になる。Hono では、CIBA とログアウトの画面、`form_post` の応答に `Content-Length` が付く。
- **振る舞いの変更（Hono）**：エンドポイントの処理の途中でエラーが投げられたとき（`storage` オプションの関数が投げたときなど）は、アプリのエラーハンドラー（`app.onError()`）の応答に、OP の CORS のヘッダーが付かなくなった。Express、Fastify、Next.js では以前からこうなっている。アプリのミドルウェアが `c.header()` で付けたヘッダーは、OP の画面の応答にも残るようになった。
