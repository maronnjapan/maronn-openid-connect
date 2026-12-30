# Provider のロジックをフレームワークから引きはがせる形にする

## その後の変更

この文書は、ステップとその下の関数をフレームワークから離したときの設計である。
その後、ハンドラーと画面もフレームワークから離し、フレームワークに依存するファイルを 1 つにした（[design-one-file-per-framework.md](design-one-file-per-framework.md)）。
いまのコードと違うのは次の点で、いまの形は新しい文書に書いてある。
ステップ、依存の型、レスポンスの記述についての記述と、マッパーは値を取り出すだけで、検証も `throw` もしないという規則は、いまもそのまま当てはまる。

- 「縁」は、フレームワークのファイル、ハンドラー、縁の 3 つの層に分かれた。フレームワークを import してよいのは、フレームワークのファイルだけである。
- ハンドラーは Hono の `c` を受け取らず、`EndpointInput`（`ProviderRequest` と依存）を受け取って `ProviderResponse` を返す。マッパーも、`Request` ではなく `ProviderRequest`（`http.ts`）から値を取り出す。`endpoints/handler.ts` の `dependenciesOf()`、`edgeOf()`、`sendResponse()` と、`app.ts` の `setRequestContext()` は無くなった（いまの `express.ts` と `fastify.ts` にある `sendResponse()` は、別の関数である）。
- Next.js の CORS を付けていた `http.ts`（いまの `http.ts` は、受け渡す値の型を書いた別のファイル）、`pages/page-request.ts`、`route.ts` の隣の `endpoint.ts` は無くなった。ブロックを持つ関数は `_oidc-provider/endpoints/<name>/pipeline.ts` にあり、Hono のツリーと同じ内容である。
- Express と Fastify の `web-router.ts` と `apply.ts` は無くなった。
- 「採らなかった案」のうち、「API 系のブロックを持つ関数を、一つの共有ファイルにまとめる」と「ルーティング、CORS、405、Cookie の書き出し、HTML とリダイレクトを共通化する」を採った。前者は、CLI のブロック編集と地図の根が `pipeline.ts` を読む形に揃ったので、妨げが無くなった。後者は、パスの照合だけをフレームワークに残し、CORS と 405 を `serveRoute()` に移した。
- `pipeline.ts` に書いていたステップの見出しのコメント（`// [id] ラベル — 仕様`）は無くなった。ステップの範囲は、ステップの関数を呼ぶ文から決まる（`packages/code-graph/src/steps.ts`）。この文書の例にある `// [parse-request] …` と、marker や「ブロックの切り出し」についての記述は、見出しを読んでいたときのものである。
- lint の `endpoint-differs` と `step-order` は、ファイルの内容が同じことを確かめる `shared-file-differs` に含まれるので無くなった。

## 目的

フレームワークを替えるときに書き直すのを「縁」だけにする。
作り直す前は、Hono のステップが `c: any` を受け取っていた（テストを除いて 179 関数）。
依存を `c.get()` で読み、リクエストを `c.req` から読み、レスポンスを `c.json()` で書いていたので、ステップとその下の関数は Hono のコンテキストなしには呼べなかった。
Express と Fastify の出力は Hono のコンテキストをまねた `WebContext` で動かし、Next.js は同じ処理を `route.ts` に直接書いていた。

## 層

| 層 | 中身 | フレームワークへの依存 |
| --- | --- | --- |
| 縁 | ルーティング、ハンドラー、リクエストの値の取り出し（マッパー）、レスポンスの組み立て、画面の描画、依存の組み立て | 許す |
| 共有 | ステップ、その下の関数、機能のロジック、ストア、リゾルバ | 許さない |
| core | プロトコルの処理 | 許さない |

共有と core の関数は、受信したリクエストと返すレスポンスについて、次のどれも引数に取らず、返さない。

- フレームワークのコンテキスト（Hono の `c`、`WebContext`、`NextRequest`）
- Web 標準の `Request`、`Response`、`Headers`、`FormData`

受け取るのは「型の付いた依存」と「取り出し済みの値」、返すのは「値」か「レスポンスの記述」だけである。
Web 標準の `Request` を受け取ってよいのは、マッパーとハンドラーまでとする。
`fetch` の応答を扱う箇所は送信側なので、この規則の対象にしない。

どのファイルがどの層かは、パスで決まる（`.github/scripts/lint-provider-layers.mjs` の `honoLayerOf()` と `nextjsLayerOf()`）。
Hono のツリー（`apps/hono/src/oidc-provider`）の縁は次のとおりで、ほかは共有である。

| 縁のファイル | 役割 |
| --- | --- |
| `app.ts`、`apply.ts`、`cors.ts` | ミドルウェア、オプション、依存の組み立て |
| `edge.ts` | 縁だけが使う値の型（`ProviderEdge`、`storage` オプションの関数の型） |
| `endpoints/handler.ts` | ハンドラーがフレームワークから要るもの（`dependenciesOf()`、`edgeOf()`、`sendResponse()`） |
| `pipeline.ts`、`endpoint.ts` | ハンドラーと、その隣に置くエンドポイントの meta |
| `page.ts`、`*.tsx`、`pages/`、`endpoints/login/login-method-view.ts` | 画面の描画、リダイレクト、Cookie の書き出し |
| `request.ts` | マッパー |
| `features/feature.ts`、`features/enabled.ts`、`features/<id>/feature.ts` | 機能のフックとルートの登録 |
| `db/index.ts`、`db/<kind>/index.ts`、`db/<kind>/instance.ts` | DB の接続（実行環境の値が要る） |

Next.js のツリー（`apps/nextjs/src/app`）では、`_oidc-provider/` の外（Route Handler、ページ、その両方が呼ぶ `pipeline.ts`、画面の `screens.ts`、エンドポイントの meta の `endpoint.ts`）がすべて縁である。
`_oidc-provider/` の下には、Hono と同じ相対パスに同じ層のファイルを置く。
そこでの縁は、Hono と同じパスの縁（`app.ts`、`edge.ts`、`features/feature.ts`、`features/enabled.ts`、`features/<id>/feature.ts`、`pages/`、`*.tsx`、`db/` の接続）に、Next.js だけの `provider.ts`（オプションと実行環境の値）、`http.ts`（レスポンスと CORS）、ページ用のマッパー（`pages/page-request.ts`）を足したものである。
Next.js はファイルの置き場所でルートを決めるので、ルーターは無く、`route.ts` と `page.tsx` の一つひとつが入口になる。

## 依存の渡し方

`dependencies.ts`（共有）に `ProviderDependencies` を置く。
中身は、設定、用途ごとの署名鍵、ストア、リゾルバ、`outboundFetch` などで、機能は `declare module` で自分の値を足す。
`views` は画面の部品なので入れず、縁に残す。

ステップと helper は、使う分だけを `Pick` で宣言する。

```ts
export async function selectTokenSigningKeys(
  deps: Pick<ProviderDependencies, 'tokenClientResolver' | 'signingKeys' | 'idTokenSigningKeys'>,
  authenticatedClientId: string,
) { … }
```

何を使うかがシグネチャに出て、コンパイラが検査する。
テストは、使う分だけのオブジェクトを渡すか、インメモリ DB の上に依存を組み立てる `providerDependencies()`（`apps/hono/src/test-support/context.ts`）を使う。

組み立ては縁がする。
Hono は `setRequestContext()`（`app.ts`）が一つのオブジェクトを組み立てて `c.set('provider', deps)` し、ハンドラーは `dependenciesOf(c)` でだけ取り出す。
`Request` を受け取る利用者の関数を持つ値（`ProviderEdge`）は、`ProviderDependencies` に入れずに `c.set('providerEdge', edge)` へ分けて置き、`edgeOf(c)` で取り出す。
機能の `context` フックは、`c` の代わりに「そこまでに組み立てた依存」を受け取る。
署名鍵を読めないときは、組み立ての段階で止める（Hono は provider のすべてのパスで 503 を返す）。

Next.js にはリクエストごとのコンテキストが無いので、`provider.ts` の `dependencies()` が同じ `createProviderDependencies()`（`app.ts`）でリクエストごとの依存を組み立てて返し、Route Handler とページがそれをステップへ渡す。
`ProviderEdge` は `provider.ts` の `edge` で、認可エンドポイントの Route Handler だけが import する。
`_oidc-provider/` の下の共有のファイルは、`provider.ts` を import しない。
署名鍵を読めないとき、`dependencies()` は `undefined` を返す。

## リクエストの値の取り出し

リクエストの値を使うステップは、使う値だけの型を export する。
値は加工しない生の値にする。

```ts
// endpoints/token/steps/parse-request.ts（共有）
export interface TokenRequestInput {
  contentType: string | null;
  authorization: string | null;
  /** 本文。読めなかったときは null。 */
  body: string | null;
}
```

その型の値を `Request` から取り出すのがマッパーである。
base のマッパーは pipeline の隣の `request.ts` に、機能のマッパーは `features/<id>/request.ts` に置く。

```ts
// endpoints/token/request.ts（縁）
export async function tokenRequestOf(request: Request): Promise<TokenRequestInput> {
  return {
    contentType: request.headers.get('Content-Type'),
    authorization: request.headers.get('Authorization'),
    body: await request.text().catch(() => null),
  };
}
```

マッパーは値を取り出して返すだけにする。
検証、依存の参照、`throw` は書かない。
メディアタイプの正規化、Bearer の切り出し、Cookie の解析、重複したパラメータの検査、どのエラーで応答するかの決定は、ステップがする。
既定の組は Web 標準の `Request` 用を一つだけ書き、Hono（`c.req.raw`）、Express、Fastify、Next.js の Route Handler で使い回す。
`Request` を持たない Next.js のページは、`headers()` と `searchParams` から同じ型を返すマッパー（`pages/page-request.ts` の `transactionReferenceOf()`）を別に持つ。
フォームを受け取るのは Route Handler（`login/submit/route.ts`、`consent/decision/route.ts` など）なので、フォームの値は `Request` 用のマッパーが読む。

本文を読むのは 1 リクエストに 1 回である。
二つのブロックが同じ本文を見る場合（userinfo の Bearer のステップと dpop のステップ）は、先に一度取り出してローカル変数で渡す。
dynamic-client-registration は、本文より先にヘッダーで拒否する順序を保つために、ヘッダーの検査を `[check-request-headers]` のステップに分けて `[parse-request]` の前に置いた。

### セッションを探す値

authorize の `[reuse-session]` と `[authenticate-silently]` は、`sessionResolver` にリクエストの値を渡してログイン中のセッションを探す。
渡すのは `Request` ではなく、取り出し済みの `SessionRequestInput`（`session.ts`）である。
既定は `{ cookie }` だけで、既定のリゾルバは Cookie の `session_id` だけを読む。

Cookie 以外の値でセッションを探したい利用者は、次の三つをする。

1. `declare module` で `SessionRequestInput` に項目を足す。
2. その値を `Request` から取り出す関数を渡す（Hono は `createApp()` / `applyOidc()` の `customSessionRequestInputOf` オプション、Next.js は `provider.ts` の同じ名前の関数）。
3. その値を読むリゾルバを `sessionResolver` に渡す。

項目を足したのに取り出す関数を渡していなければ、型検査で落ちる（`edge.ts` の `SessionRequestInputOption`。`keyof CustomSessionRequestInput` が空でないときだけ、オプションが必須になる）。
これは型のテストで確かめている（`apps/hono/type-tests/session-request-input/`。項目を足した別のプログラムとして `pnpm typecheck` がコンパイルし、関数を渡さない `createApp()` / `applyOidc()` が通ると落ちる）。
`cookie` は利用者の関数の値で上書きできない（`sessionRequestInputOf()` がスプレッドの後に置く）。
core は、`SessionResolver<TInput>` と `resolvePromptNoneSession<TInput>()` に型引数を足して、これを受け取れるようにした。

## レスポンス

ステップは `Response` を作らず、記述（`endpoints/response.ts` の `EndpointResponse`。`status`、`headers`、`body` か `text`）を返す。
失敗するステップは例外を投げ、そのエンドポイントの `respond-error` のステップが失敗の記述を返す。
記述からフレームワークのレスポンスを作る関数は、フレームワークごとに一つだけ置く（Hono は `sendResponse()`、Next.js は `toResponse()`）。

Hono の `sendResponse()` は、必ず `c.header()` と `c.json()` / `c.body()` で作る。
`new Response()` を返すと、CORS ミドルウェアが `c.header()` で付けたヘッダーが落ちるからである（hono 4.13.23 で確かめた）。

処理の途中で決まるレスポンスヘッダーは `DPoP-Nonce` だけである。
ハンドラーが `responseHeaders` を一つ持ち、ステップがそこへ書き、ハンドラーが成功、失敗、途中で返す応答のどれにも付ける。
`dpopNonceCheckedAt` は、前の dpop ブロックの戻り値にして、後の dpop ブロックへ引数で渡す。

リダイレクト、Cookie の書き出し、HTML の描画は縁に残す。
authorize は、ステップが結果（リダイレクト先、form_post、エラー画面）を値で返し、縁が描画する。

## ハンドラーの形

```ts
// endpoints/token/pipeline.ts（縁）
tokenApp.post('/', async (c) => {
  const responseHeaders: ResponseHeaders = {};
  return sendResponse(c, await token(dependenciesOf(c), c.req.raw, responseHeaders), responseHeaders);
});

/** トークンエンドポイントのステップを順に呼び、レスポンスの記述を返す。 */
async function token(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] トークンリクエストを解析する — RFC 6749 §4.1.3 / §3.2
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));
    // …
  } catch (error) {
    return respondTokenError(error);
  }
}
```

```ts
// token/route.ts（Next.js の縁）
export async function POST(request: Request): Promise<Response> {
  const deps = await dependencies();
  if (!deps) return withCors(request, clientCors, signingKeysUnavailable());
  const responseHeaders: ResponseHeaders = {};
  const response = await token(deps, request, responseHeaders);
  return withCors(request, clientCors, toResponse(response, responseHeaders));
}

/** トークンエンドポイントのステップを順に呼び、レスポンスの記述を返す（本文は Hono の `token()` と同じ）。 */
async function token(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> { … }
```

Hono を知っているのは、登録の数行と `dependenciesOf()` / `edgeOf()` / `sendResponse()` だけである。
この三つは、コンテキストのうち使う部分だけを構造的な型で受けるので、Express と Fastify の出力（`WebRouter`）でも同じコードが動く。
ブロックを持つ関数は `request` をマッパーへ渡すだけなので、Hono と Next.js で本文が同じになり、フレームワークなしでテストできる。
Next.js を知っているのは、`GET` / `POST` の数行と `dependencies()` / `toResponse()` / `withCors()` だけである。
ログインと同意は、ページと Route Handler の両方が同じステップを呼ぶので、ブロックを持つ関数を `login/pipeline.ts` と `consent/pipeline.ts` に置き、ページは `transactionReferenceOf()` の値を、Route Handler は `Request` のマッパーの値を渡す。
機能の画面（CIBA、デバイス、ログアウト）は、Route Handler がステップの結果を受け取り、隣の `screens.ts` の `respond()` が画面にする。
authorize のブロックを持つ関数だけは `ProviderEdge` も受け取り、`sessionRequestInputOf(request, edge)` に渡す。
step id と marker は変えていない。

## 決めたこと

1. **セッションのリゾルバ**。core に型引数を足し、アプリは `Request` を渡さない。既定は Cookie だけにし、Cookie 以外の値は、利用者が型と取り出す関数を足して渡す。`Request` を共有側に残す例外を作らずに、Cookie 以外でセッションを探す使い方にも対応するためである。
2. **署名鍵を読めないときに止める範囲**。Hono に揃える。Next.js も組み立ての段階で鍵を読み、鍵を使わないエンドポイントも止める。Route Handler は `signingKeysUnavailable()` の 503 で応答し、ページは HTTP のステータスを選べないので `error-view.tsx` のエラー画面を描画して止める。
3. **dynamic-client-registration**。ヘッダーで確かめるステップ `[check-request-headers]` を分け、step を一つ足す。
4. **共有側のファイルの一本化**。今回は考えない。二つのツリーに同じ内容を置き、lint で一致を検査するところまでにする。
5. **機能のフック**。Next.js の `_oidc-provider/features/feature.ts` と `features/enabled.ts` を Hono と同じ相対パスに置き、ルートの登録を除いた同じ名前のフック（`discoveryOf()`、`tokenGrantsOf()`、`applyContextOf()` など）を持たせる。共有のステップは、どちらのツリーでも同じ import で機能のフックを読める。
6. **モジュール直下の状態**。`shared()`（`shared.ts`。`globalThis` に名前を付けて置く）を共有のファイルにし、二つのツリーで同じ置き方にする。機能の設定のオブジェクト（`features/<id>/config.ts`）と、DPoP のインスタンスごとのノンスの鍵がこれを使う。依存（`ProviderDependencies`）へ移す案は、アプリが起動時に設定を書き換える今の使い方（`extend…Config()`）を変えるので採らなかった。
7. **Next.js の依存の組み立て**。`_oidc-provider/app.ts` に Hono と同じ `OidcProviderOptions` と `createProviderDependencies()` を置き、`provider.ts` は利用者が編集するオプションと実行環境の値だけを持つ。
8. **Next.js のレスポンス**。記述から `Response` を作るのは `http.ts` の `toResponse()` だけにし、`Request` をキーにした `WeakMap`（`setResponseHeader()`）は消した。CORS は `withCors()` のままである。
9. **エンドポイントの meta**。Next.js の `route.ts` / `pipeline.ts` の隣に、Hono と同じ内容の `endpoint.ts` を置く（import の行だけが違う）。lint が、内容が同じこと（`endpoint-differs`）、対応するファイルがあること（`endpoint-missing`）、marker の並びが同じこと（`step-order`）を検査する。
10. **環境変数**。環境変数の既定を読むのは縁である。Next.js では `provider.ts` と `features/<id>/feature.ts` が読み（`OIDC_DPOP_NONCE_SECRET`、`readGoogleLoginConfig()`）、共有のファイルは読まない。
11. **テストの置き場所**。共有のファイルのテストは Hono のツリーに置く。Next.js のツリーには、縁（Route Handler、`http.ts`、`provider.ts` の形）のテストと、Next.js の小さな test-support で動く共有のファイルのテストを残す。同じ内容のファイルを二度テストしない。
12. **CLI のフロー**。フレームワークのフローとカタログは、そのフレームワークのソースから作る。Next.js のステップも関数になったので、Route Handler のブロックを切り出す仕組み（`<root>.blocks.json`）を消し、どのルートにも `<root>.catalog.json` を焼き込む。`maronn-oidc generate nextjs --flow` は、ステップの並べ替えと取り外しを生成コードに反映する。

## 採らなかった案

- **API 系のブロックを持つ関数を、一つの共有ファイルにまとめる**。本文は Hono と Next.js で同じになるが、CLI のブロック編集と地図の根は「Hono は `pipeline.ts`、Next.js は `route.ts`（ログインと同意は `pipeline.ts`）」を前提にしている。ステップが揃った今も、別の判断として残す。
- **Next.js 側を Hono のツリーから生成する**。一致の検査までにし、進めるかは別に決める。
- **全ヘッダーを入れた独自のリクエストオブジェクトを作って、ステップへ渡す**。ステップの中で取り出す形に戻り、何を読むかがシグネチャから消える。
- **セッションのリゾルバに `Request` を渡す道を残す**。Cookie 以外の値は、上の手順で足す。
- **ルーティング、CORS、405、Cookie の書き出し、HTML とリダイレクトを共通化する**。フレームワークごとに形が違い、縁の仕事である。
- **`operator.ts` を対象にする**。抽出の対象外である。

## 型付きの依存と地図

[design-traceable-wiring.md](design-traceable-wiring.md) は、「context 全体を型付き DI にする (b2)」を単独では採らないとした。
型を付けても、地図が値の構築元まで届くわけではないからである。
今回は目的が違う（フレームワークからの分離）ので採った。
構築元への到達は今までどおり、エンドポイントが呼ぶ helper (b1) と、型付きのメンバーと callback の橋 (a3) で確かめ、型付きの依存を到達の根拠にしない。
何を消し、何を残したかは、同じ文書の「型付きの依存との関係」に書いた。

## 挙動が変わる点

1. Content-Type で拒否するリクエストでも、本文を先に読む。応答は変わらない。dynamic-client-registration は除く（`[check-request-headers]` が本文より前に拒否する）。
2. 本文は `Request` から直接 1 回だけ読むので、Hono の `c.req.text()` のキャッシュを通らない。provider の前段に本文を読むミドルウェアを置く構成では読めなくなる。必要になったら、Hono 用のマッパーだけを `c.req` 経由の組に差し替える。
3. dynamic-client-registration に step（`[check-request-headers]`）が一つ増え、生成コードの marker と graph に出る。
4. Next.js では、署名鍵を読めないとき、鍵を使わないエンドポイントも止まる。Route Handler は、どのステップよりも前に 503 を返す（登録エンドポイントは、メディアタイプと長さを確かめる前に 503 を返す）。
5. `sessionResolver` オプションが受け取る値が、`Request` から `SessionRequestInput` に変わる。生成コードに独自のリゾルバを渡している利用者に影響する。
6. 機能の `context` フックの入力が、`c` から「そこまでに組み立てた依存」に変わる。
7. Express と Fastify の `WebContext` から、縁が使わない Hono 互換のメソッド（`c.req.text()`、`c.req.parseBody()`、`c.text()`、`c.html()`、`c.redirect()`）が無くなる。
8. Next.js では、ログイン、同意、トランザクションのエラーで `/oidc-error` へ移すときの文言が、共有のステップが返すものになる。
9. Next.js では、フォームの隠しフィールドの `transaction_id` が繰り返されたとき、最後の値を読む（Hono と同じマッパー）。
10. Next.js の生成コードの配置が変わる（`_oidc-provider/features/enabled.ts`、`_oidc-provider/endpoints/`、各ルートの `endpoint.ts`、`login/pipeline.ts`、`consent/pipeline.ts`）。`maronn-oidc graph nextjs --format json` と `explain nextjs` は、ステップの `module` にステップのファイルを、`functionId` にそのステップの関数を出す。

## 検査

規則は lint（`.github/scripts/lint-provider-layers.mjs`、`pnpm run lint`）が検査する。
規則と理由は [design-change-trail-and-decision-cases.md](design-change-trail-and-decision-cases.md) の「貢献者に課す規則」に書いた。
規則を満たさないファイルを見逃す許可リスト（`.github/scripts/provider-layers-allowlist.json`）は空である。
新しく載せたファイルは、違反がなくなっても載ったままなら検査が落ちる。

## 進み具合

Hono のツリーと Next.js のツリーは、すべてのエンドポイントと機能がこの形になっていて、許可リストは空である。
Express と Fastify の出力は、Hono のツリーから今までどおり作る。

Next.js のツリーについて、lint が確かめることは次のとおりである。

- `shared-file-missing`、`shared-file-differs`、`shared-file-unpaired`：Hono の共有側のファイルが、Next.js の同じ相対パスに、同じ内容である
- `framework-type`、`framework-import`、`context-parameter`：`_oidc-provider/` の下の共有の関数が、`Request` / `Response` を受け渡さず、`next/*` を import しない
- `endpoint-missing`、`endpoint-differs`、`step-order`：Hono の `endpoint.ts` ごとに、同じ内容の `endpoint.ts` を持つ `route.ts` か `pipeline.ts` があり、step id の並びが同じである

残っているのは、「採らなかった案」に挙げた二つ（ブロックを持つ関数の一本化、Next.js のツリーの生成）である。
ステップの meta に手で書いた `calls` も残っていたが、CLI のビルドが呼び出し先を型から調べるようにしたときに消した。
