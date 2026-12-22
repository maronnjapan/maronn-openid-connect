# フレームワークに依存するファイルを 1 つにする

## 目的

生成した OP を別のフレームワークへ移すときに、書き直すファイルを 1 つにする。
Hono で動かすなら `hono.ts`、Next.js で動かすなら `nextjs.ts` だけがフレームワークを知っていて、ほかのファイルはそのまま使える形にする。

作り直す前は、ステップとその下の関数はフレームワークから離れていた（[design-provider-logic-off-the-framework.md](design-provider-logic-off-the-framework.md)）。
残っていた依存は次のとおりである。

- Hono のツリーでは、`pipeline.ts` と `page.tsx` がどれも `Hono` のルーターを作り、ハンドラーが `c` を受け取っていた。CORS と依存の組み立てもミドルウェアだった。
- Express と Fastify の出力は、Hono のルーターとコンテキストをまねた `web-router.ts` の上で動いていた。
- Next.js のツリーでは、ステップを呼ぶブロックと CORS、署名鍵を使えないときの応答を、25 の `route.ts` がそれぞれ書いていた。`page.tsx` は `next/headers` と `next/navigation` を直接呼んでいた。

このため、フレームワークを替えるには、エンドポイントの数だけファイルを書き直す必要があった。

## リクエストの流れ

1. フレームワークのファイルが、フレームワークのリクエストを `ProviderRequest`（`edge.ts`）にする。中身は Web 標準の `Request` と、Cloudflare Workers のバインディングのような実行環境の値 `env` である。
2. `serveRoute()`（`endpoints/serve.ts`）が、CORS、HTTP メソッドの検査、依存の組み立て、エンドポイントのハンドラーを順に実行し、Web 標準の `Response` を返す。
3. フレームワークのファイルが、その `Response` をフレームワークのレスポンスにする。

フレームワークのファイルに書くのは、パスの登録と、1 と 3 の変換だけである。
`hono.ts` の中身は次のとおりである。

```ts
export function applyOidc(app: Hono<any>, options: ApplyOidcOptions): void {
  const provider = createProvider(options);
  for (const route of provider.routes) {
    app.all(route.path, async (c) => toHonoResponse(c, await provider.handle(route, toProviderRequest(c))));
  }
}
```

エンドポイントは、パス、HTTP メソッドごとのハンドラー、CORS の種類を 1 つの値（`ProviderRoute`）にして export する。

```ts
export const tokenRoute = {
  path: '/token',
  handlers: { POST: handleTokenRequest },
  cors: 'protected',
} satisfies ProviderRoute;
```

`createProvider()`（`app.ts`）は、すべての OP にあるルートと、機能のフック `routes` が足すルートを 1 つの一覧にして返す。
フレームワークのファイルは、この一覧を回してパスを登録する。

### Next.js

Next.js はファイルの置き場所でルートを決めるので、`route.ts` と `page.tsx` は無くせない。
その代わり、中身を、エンドポイントを名指す 1 行にした。

```ts
// token/route.ts
export const { POST, OPTIONS } = routeHandlers(tokenRoute);
```

```tsx
// login/page.tsx
export default pageComponent(loginPage);
```

`nextjs.ts` の `routeHandlers()` は、リクエストを `handleRequest()` に渡す関数を HTTP メソッドごとに作る。
`pageComponent()` は、`Request` を受け取らないページのために、`headers()` と `searchParams` から `Request` を組み立てて `handlePage()` に渡し、返った画面を描画する。
`handleRequest()` と `handlePage()` は `handle.ts` にあり、`provider.ts` の設定で `serveRoute()` と `renderPage()` を呼ぶ。Hono のツリーの `Provider.handle()` に当たる。
`handlePage()` は画面と一緒にステータスコード（200、404、503）を返す。Next.js のページはステータスコードを選べないので、`nextjs.ts` は 404 のときに `notFound()` を呼び、503 の画面は 200 で返す。
ステップを呼ぶブロックは `route.ts` から `_oidc-provider/endpoints/<name>/pipeline.ts` に移り、Hono のツリーと同じ内容のファイルになった。
`routes.test.ts` は、`route.ts` と `page.tsx` の置き場所が、それが名指すルートのパスと同じであることと、受け付ける HTTP メソッドをすべて export していることを確かめる。

## 層

どのファイルがどの層かは、パスで決まる（`.github/scripts/lint-provider-layers.mjs`）。

| 層 | ファイル | フレームワークの import | `Request` / `Response` | 二つのツリーで同じ内容か |
| --- | --- | --- | --- | --- |
| フレームワーク | `hono.ts`、`nextjs.ts`、Next.js の `_oidc-provider/` の外。Express と Fastify の `express.ts`、`fastify.ts`、`node-adapter.ts` は `apps/hono/src/web/` に置く | 許す | 許す | 違う |
| ハンドラー | `pipeline.ts`、`endpoint.ts`、`endpoints/handler.ts`、`endpoints/serve.ts`、`cors.ts` | 許さない | 許す | 同じ |
| 縁 | 画面（`page.ts`、Next.js の `pages.ts`、`*.tsx`、`screens.ts`、`pages/`）、`app.ts`、`provider.ts`、`handle.ts`、`edge.ts`、機能の登録、DB の接続 | 許さない | 許す | 違ってよい |
| マッパー | `request.ts` | 許さない | `Request` だけ | 同じ |
| 共有 | ステップ、その下の関数、機能のロジック、ストア、リゾルバ | 許さない | 許さない | 同じ |
| core | プロトコルの処理 | 許さない | 許さない | Next.js は Hono のツリーのものを読む |

Hono のツリーの `*.tsx` は、`hono/jsx` と `hono/html` だけを import してよい。
この 2 つは JSX を文字列にする道具で、Hono のアプリがなくても動く。
そのため、Express、Fastify、それ以外へ移した後も、`hono` の package は画面のために残る。

## 決めたこと

1. **受け渡しは Web 標準の `Request` と `Response` にする**。Hono、Next.js、Remix、Cloudflare Workers、Bun、Deno はこの型をそのまま扱う。Node.js の `http` の上で動く Express と Fastify には、変換する `node-adapter.ts` を 1 つ置く。
2. **CORS、405、HEAD、署名鍵を使えないときの 503 は OP が返す**。フレームワークのファイルはパスだけを照合する。フレームワークを替えても、これらの応答は変わらない。
3. **`/token` のようなパスはすべての HTTP メソッドで登録する**。メソッドごとに登録すると、405 と `Allow` ヘッダーがフレームワークの既定の応答になり、フレームワークごとに違ってしまう。
4. **`applyOidc()` のほかに入口を作らない**。`createApp()` は Hono のアプリを返していたので消した。OP だけのアプリも `applyOidc(new Hono(), options)` で作る。
5. **`storage` オプションの関数と `createDatabase()` は `ProviderRequest` を受け取る**。以前は Hono の `Context` を受け取っていた。`env` という名前を残したので、`c.env.DB` を読むコードは、引数の名前を変えなくても動く。
6. **Next.js の `next/script` は、フレームワークのファイルが画面に渡す**。Google のボタンは、React が画面を引き継いだ後にスクリプトを読み込む必要がある。読み込み方はフレームワークで違うので、`nextjs.ts` が `Script` を `PageInput` に入れる。
7. **Hono の応答は、ボディを読み終えてから作る**。`Response` をそのまま返すと、`@hono/node-server` は `Content-Length` を付けずに `Transfer-Encoding: chunked` で送る。`toHonoResponse()` はボディをバイト列にしてから `c.newResponse()` に渡す。
8. **Hono の応答のヘッダーは、`c.header()` で一つずつ書く**。`Response` に入れて返すと、アプリのミドルウェアが `c.res` に書いたヘッダーが、OP の同じ名前のヘッダーを上書きする。`hono/cors` を OP の前に置いたアプリで、`corsOrigins` で許可していないオリジンに `/token` の応答を読ませたり、`Cache-Control: no-store` を失ったりする。
9. **CLI は、もう生成しないファイルを一覧で示し、消さない**。利用者が変更したファイルが混ざっていることがあり、`apply.ts` のように、移すべき変更が入っているかもしれないからである。利用者が消すまで、実行するたびに示す。
10. **Next.js のツリーでは、画面のルートを `pages.ts(x)` に書く**。Hono のツリーの `page.ts(x)` に当たる。Next.js のエディタのプラグインは、`app/` の下の `page.*` を、`_oidc-provider/` の中のものも App Router のページとして検査し、`loginPage` などの export をエラーとして示すからである。

## 採らなかった案

- **Next.js のルートを、`[...path]/route.ts` の 1 ファイルにまとめる**。フレームワークのファイルは 1 つになるが、アプリのほかのルートと重なるパスをすべて受けることになる。`login/page.tsx` のような React のページも置けない。
- **エンドポイントを、パスの文字列で引く**（`routeHandlers('/token')`）。`route.ts` は 1 行になるが、型からエンドポイントへ辿れず、地図と CLI の機能の除去が効かない。使わないエンドポイントのコードも、すべての `route.ts` に入る。
- **独自のリクエストとレスポンスの型を定義する**。どのフレームワークでも変換が要るようになり、Web 標準の型をそのまま扱うフレームワークでは手間が増えるだけになる。
- **Express と Fastify で `web-router.ts` を使い続ける**。エンドポイントが Hono の `c` を受け取る形を残すことになる。`Request` を受け取る形にすれば、ルーターもコンテキストのまねも要らない。
- **画面を JSX から文字列のテンプレートに変えて、`hono` の package を外す**。依存は 1 つ減るが、JSX が行っているエスケープを手で書くことになる。信頼できない値（`login_hint` など）を画面に出すので、この変更は採らない。
- **Next.js の画面も Hono と同じ HTML にする**。React で書いたアプリに、ログインと同意の画面を合わせられなくなる。

## 挙動が変わる点

エンドポイントへのリクエスト 976 件（認可からトークンの発行までの成功、エラー、405、プリフライト）を、作り直す前と後の OP へ送り、応答のステータス、ヘッダー、ボディを比べた。
Next.js と Fastify では差がなかった。
ほかのフレームワークと、比べたリクエストに含まれない場合の差は次のとおりで、どれも受け入れる。

- Hono では、CIBA とログアウトの画面、`form_post` の応答に `Content-Length` が付く。
- Express では、パスの照合が Express の設定（既定は、大文字と小文字、末尾のスラッシュを区別しない）に従う。以前は `/token/` が 404 だった。OP が知らないパスの 404 のボディは、Express の標準のものになる。
- Hono では、エンドポイントの処理の途中でエラーが投げられたとき（`storage` オプションの関数が投げたときなど）の応答に、OP の CORS のヘッダーが付かない。応答を作るのはアプリのエラーハンドラーだからである。Express、Fastify、Next.js では以前からこうなっている。
- Hono では、アプリのミドルウェアが `c.header()` で付けたヘッダーが、OP の画面の応答にも残る。以前は、JSON の応答だけに残っていた。
- Next.js の `/login` に `error` クエリが 2 つ以上付いているとき、最初の値のメッセージを出す。
- `/device/unknown` のような、登録していない下位のパスは OP に届かない。署名鍵を使えないときも、503 ではなくアプリの 404 になる。

## 検査

- `.github/scripts/lint-provider-layers.mjs` が、フレームワークの import がフレームワークの層だけにあること（`framework-import`）、ハンドラー、マッパー、共有のファイルが二つのツリーで同じ内容であること（`shared-file-*`）、Hono のツリーのエンドポイントのパスごとに Next.js の `route.ts` か `page.tsx` があること（`endpoint-missing`）、`_oidc-provider/` に `page.*` のような App Router のファイルの名前を使わないこと（`app-router-name`）を確かめる。
- `packages/cli/src/__tests__/framework-file.test.ts` が、CLI の出力でも、フレームワークを import するのが 1 つのファイルだけであることを確かめる。
- 規則とその理由は [design-change-trail-and-decision-cases.md](design-change-trail-and-decision-cases.md) の「貢献者に課す規則」にある。
