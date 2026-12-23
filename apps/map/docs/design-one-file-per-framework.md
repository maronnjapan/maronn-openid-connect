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

1. フレームワークのファイルが、フレームワークのリクエストを `ProviderRequest` にする。
2. `serveRoute()`（`endpoints/serve.ts`）が、CORS、HTTP メソッドの検査、依存の組み立て、エンドポイントのハンドラーを順に実行し、`ProviderResponse` を返す。
3. フレームワークのファイルが、その `ProviderResponse` をフレームワークのレスポンスにして送る。

フレームワークのファイルに書くのは、パスの登録と、1 と 3 の変換だけである。

受け渡す 2 つの値の型は `http.ts` にある。
文字列や数値、それらをまとめたオブジェクトと配列、ボディを読む関数でできていて、フレームワークの型も、Fetch API の `Request` と `Response` も含まない。

```ts
interface ProviderRequest {
  method: string;
  query: string;
  headers: Readonly<Record<string, string | undefined>>; // 名前は小文字
  readBody: () => Promise<string>;
  env?: any; // Cloudflare Workers のバインディングのような、実行環境の値
}

interface ProviderResponse {
  status: number;
  headers: Readonly<Record<string, string>>; // Set-Cookie のほか
  cookies: readonly string[]; // Set-Cookie の値を 1 つずつ
  body: string | null;
}
```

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
`pageComponent()` は、リクエストを引数で受け取らないページのために、`headers()` と `searchParams` から `ProviderRequest` を作って `handlePage()` に渡し、返った画面を描画する。
`handleRequest()` と `handlePage()` は `handle.ts` にあり、`provider.ts` の設定で `serveRoute()` と `renderPage()` を呼ぶ。Hono のツリーの `Provider.handle()` に当たる。
`handlePage()` は画面と一緒にステータスコード（200、404、503）を返す。Next.js のページはステータスコードを選べないので、`nextjs.ts` は 404 のときに `notFound()` を呼び、503 の画面は 200 で返す。
ステップを呼ぶブロックは `route.ts` から `_oidc-provider/endpoints/<name>/pipeline.ts` に移り、Hono のツリーと同じ内容のファイルになった。
`routes.test.ts` は、`route.ts` と `page.tsx` の置き場所が、それが名指すルートのパスと同じであることと、受け付ける HTTP メソッドをすべて export していることを確かめる。

## 層

どのファイルがどの層かは、パスで決まる（`.github/scripts/lint-provider-layers.mjs`）。

| 層 | ファイル | フレームワークの import | リクエストとレスポンスの受け渡し | 二つのツリーで同じ内容か |
| --- | --- | --- | --- | --- |
| フレームワーク | `hono.ts`、`nextjs.ts`、Next.js の `_oidc-provider/` の外。Express と Fastify の `express.ts`、`fastify.ts` は `apps/hono/src/web/` に置く | 許す | フレームワークの値と、`ProviderRequest` / `ProviderResponse` を変換する | 違う |
| ハンドラー | `pipeline.ts`、`endpoint.ts`、`endpoints/handler.ts`、`endpoints/serve.ts`、`cors.ts`、`http.ts` | 許さない | `ProviderRequest` を受け取り、`ProviderResponse` を返す | 同じ |
| 縁 | 画面（`page.ts`、Next.js の `pages.ts`、`*.tsx`、`screens.ts`、`pages/`）、`app.ts`、`provider.ts`、`handle.ts`、`edge.ts`、機能の登録、DB の接続 | 許さない | ハンドラーと同じ | 違ってよい |
| マッパー | `request.ts` | 許さない | `ProviderRequest` から値を取り出す | 同じ |
| 共有 | ステップ、その下の関数、機能のロジック、ストア、リゾルバ | 許さない | どちらも受け取らない。取り出し済みの値を受け取り、値かレスポンスの記述を返す | 同じ |
| core | プロトコルの処理 | 許さない | 共有と同じ | Next.js は Hono のツリーのものを読む |

Fetch API の `Request`、`Response`、`Headers`、`FormData` は、フレームワークのファイルのほかでは、型にも値にも使わない。
バックチャネルログアウトのように OP から外へ `fetch()` で送るときの応答は、この規則の対象にしない。

Hono のツリーの `*.tsx` は、`hono/jsx` と `hono/html` だけを import してよい。
この 2 つは JSX を文字列にする道具で、Hono のアプリがなくても動く。
そのため、Express、Fastify、それ以外へ移した後も、`hono` の package は画面のために残る。

## 決めたこと

1. **受け渡しは、フレームワークにも Fetch API にも依存しない値にする**。最初は Web 標準の `Request` と `Response` で受け渡していた。Node.js の `http` の上で動く Express と Fastify では、`Request` を組み立てて `Response` を書き出すためのファイル（`node-adapter.ts`）がもう 1 つ要った。Next.js のページも、`Request` を作るためだけに URL のオリジンを決めていた。値にすると、変換は値を写すだけになり、フレームワークごとに 1 ファイルで済む。
2. **ボディは、読む関数 `readBody()` で渡す**。文字列で渡すと、変換のたびにボディを読むことになる。`/register` はヘッダーを確かめてからボディを読み、GET、405、プリフライトではボディを読まない。関数にすれば、この順を OP が決められる。Fastify だけは、OP を呼ぶ前に、アプリの `bodyLimit` までのボディを Fastify が読む。
3. **フォームは `application/x-www-form-urlencoded` だけを読む**。`Request.formData()` は `multipart/form-data` も読んでいたが、OP の画面も、仕様がフォームで受け取ると定めたエンドポイントも、この形式しか使わない。JSON を受け取る `/register` は、`formOf()` を使わない。
4. **`Set-Cookie` は、ほかのヘッダーと分けて `cookies` に並べる**。`Set-Cookie` の値は、カンマでつないで 1 つのヘッダーにすると意味が変わることがある（RFC 6265 §3）。値ごとに 1 つのヘッダーで送るので、名前と値の 1 対 1 のオブジェクトには入らない。
5. **CORS、405、HEAD、署名鍵を使えないときの 503 は OP が返す**。フレームワークのファイルはパスだけを照合する。フレームワークを替えても、これらの応答は変わらない。
6. **`/token` のようなパスはすべての HTTP メソッドで登録する**。メソッドごとに登録すると、405 と `Allow` ヘッダーがフレームワークの既定の応答になり、フレームワークごとに違ってしまう。
7. **`applyOidc()` のほかに入口を作らない**。`createApp()` は Hono のアプリを返していたので消した。OP だけのアプリも `applyOidc(new Hono(), options)` で作る。
8. **`storage` オプションの関数と `createDatabase()` は `ProviderRequest` を受け取る**。以前は Hono の `Context` を受け取っていた。`env` という名前を残したので、`c.env.DB` を読むコードは、引数の名前を変えなくても動く。
9. **Next.js の `next/script` は、フレームワークのファイルが画面に渡す**。Google のボタンは、React が画面を引き継いだ後にスクリプトを読み込む必要がある。読み込み方はフレームワークで違うので、`nextjs.ts` が `Script` を `PageInput` に入れる。
10. **Hono の応答のヘッダーは、`c.header()` で一つずつ書く**。`c.newResponse()` の引数で渡すと、アプリのミドルウェアが `c.res` に書いたヘッダーが、OP の同じ名前のヘッダーを上書きする。`hono/cors` を OP の前に置いたアプリで、`corsOrigins` で許可していないオリジンに `/token` の応答を読ませたり、`Cache-Control: no-store` を失ったりする。
11. **CLI は、もう生成しないファイルを一覧で示し、消さない**。利用者が変更したファイルが混ざっていることがあり、`apply.ts` のように、移すべき変更が入っているかもしれないからである。利用者が消すまで、実行するたびに示す。
12. **Next.js のツリーでは、画面のルートを `pages.ts(x)` に書く**。Hono のツリーの `page.ts(x)` に当たる。Next.js のエディタのプラグインは、`app/` の下の `page.*` を、`_oidc-provider/` の中のものも App Router のページとして検査し、`loginPage` などの export をエラーとして示すからである。

## 採らなかった案

- **Next.js のルートを、`[...path]/route.ts` の 1 ファイルにまとめる**。フレームワークのファイルは 1 つになるが、アプリのほかのルートと重なるパスをすべて受けることになる。`login/page.tsx` のような React のページも置けない。
- **エンドポイントを、パスの文字列で引く**（`routeHandlers('/token')`）。`route.ts` は 1 行になるが、型からエンドポイントへ辿れず、地図と CLI の機能の除去が効かない。使わないエンドポイントのコードも、すべての `route.ts` に入る。
- **Web 標準の `Request` と `Response` で受け渡す**。Hono と Next.js では変換がほとんど要らないが、OP の中で `Request` と `Response` を組み立てる処理と、Node.js のフレームワークのための変換が残る（「決めたこと」の 1）。
- **Express と Fastify で `web-router.ts` を使い続ける**。エンドポイントが Hono の `c` を受け取る形を残すことになる。`ProviderRequest` を受け取る形にすれば、ルーターもコンテキストのまねも要らない。
- **画面を JSX から文字列のテンプレートに変えて、`hono` の package を外す**。依存は 1 つ減るが、JSX が行っているエスケープを手で書くことになる。信頼できない値（`login_hint` など）を画面に出すので、この変更は採らない。
- **Next.js の画面も Hono と同じ HTML にする**。React で書いたアプリに、ログインと同意の画面を合わせられなくなる。

## 挙動が変わる点

エンドポイントへのリクエスト 976 件（認可からトークンの発行までの成功、エラー、405、プリフライト）を、作り直す前と後の OP へ送り、応答のステータス、ヘッダー、ボディを比べた。
Next.js と Fastify では差がなかった。
ほかのフレームワークと、比べたリクエストに含まれない場合の差は次のとおりで、どれも受け入れる。

- Hono では、CIBA とログアウトの画面、`form_post` の応答に `Content-Length` が付く。
- Express では、パスの照合が Express の設定（既定は、大文字と小文字、末尾のスラッシュを区別しない）に従う。以前は `/TOKEN` や `/device/login/` が 404 だった。OP が知らないパスの 404 のボディは、Express の標準のものになる。
- Hono では、エンドポイントの処理の途中でエラーが投げられたとき（`storage` オプションの関数が投げたときなど）の応答に、OP の CORS のヘッダーが付かない。応答を作るのはアプリのエラーハンドラーだからである。Express、Fastify、Next.js では以前からこうなっている。
- Hono では、アプリのミドルウェアが `c.header()` で付けたヘッダーが、OP の画面の応答にも残る。以前は、JSON の応答だけに残っていた。
- Next.js の `/login` に `error` クエリが 2 つ以上付いているとき、最初の値のメッセージを出す。
- `multipart/form-data` で送ったフォームは、フィールドが空のフォームとして扱う。OP の画面のフォームは、この形式では送らない。
- Express では、`express.urlencoded()` のようなボディパーサーを `applyOidc()` より前に置くと、OP がボディを読めない。以前と同じく 500 になるが、エラーのメッセージは `applyOidc()` を先に呼ぶように伝えるものになった。
- Fastify では、`onSend` フックが非同期のアプリでも、応答を 1 回だけ送る。以前は、二度目の送信がエラーとしてログに残っていた。
- `/device/unknown` のような、登録していない下位のパスは OP に届かない。署名鍵を使えないときも、503 ではなくアプリの 404 になる（Fastify では以前からこうなっている）。

## 検査

- `.github/scripts/lint-provider-layers.mjs` が、フレームワークの import がフレームワークの層だけにあること（`framework-import`）、Fetch API の `Request` や `Response` をほかの層が型に使わず、作らないこと（`framework-type`）、共有のファイルが `ProviderRequest` も受け取らないこと（`request-import`）、ハンドラー、マッパー、共有のファイルが二つのツリーで同じ内容であること（`shared-file-*`）、Hono のツリーのエンドポイントのパスごとに Next.js の `route.ts` か `page.tsx` があること（`endpoint-missing`）、`_oidc-provider/` に `page.*` のような App Router のファイルの名前を使わないこと（`app-router-name`）を確かめる。
- `packages/cli/src/__tests__/framework-file.test.ts` が、CLI の出力でも、フレームワークを import するのが 1 つのファイルだけであることを確かめる。
- 規則とその理由は [design-change-trail-and-decision-cases.md](design-change-trail-and-decision-cases.md) の「貢献者に課す規則」にある。
