# Provider のロジックをフレームワークから引きはがせる形にする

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

Next.js のツリー（`apps/nextjs/src/app`）では、`_oidc-provider/` の外（Route Handler、ページ、Server Action）がすべて縁である。
`_oidc-provider/` の下には、Hono と同じ相対パスに同じ層のファイルを置く。
そこでの縁は、`provider.ts`（依存の組み立て）、`http.ts`（レスポンスと CORS）、ページ用のマッパー（`page-request.ts`）である。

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
`Request` を持たない Next.js のページと Server Action は、`cookies()` / `headers()` / `searchParams` / `FormData` から同じ型を返すマッパーを別に書く。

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
core は、`SessionResolver<TInput = Request>` と `resolvePromptNoneSession<TInput>()` に型引数を足して、これを受け取れるようにした。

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

Hono を知っているのは、登録の数行と `dependenciesOf()` / `edgeOf()` / `sendResponse()` だけである。
この三つは、コンテキストのうち使う部分だけを構造的な型で受けるので、Express と Fastify の出力（`WebRouter`）でも同じコードが動く。
ブロックを持つ関数は `request` をマッパーへ渡すだけなので、Hono と Next.js で本文が同じになり、フレームワークなしでテストできる。
authorize のブロックを持つ関数だけは `ProviderEdge` も受け取り、`sessionRequestInputOf(request, edge)` に渡す。
step id と marker は変えていない。

## 決めたこと

1. **セッションのリゾルバ**。core に型引数を足し、アプリは `Request` を渡さない。既定は Cookie だけにし、Cookie 以外の値は、利用者が型と取り出す関数を足して渡す。`Request` を共有側に残す例外を作らずに、Cookie 以外でセッションを探す使い方にも対応するためである。
2. **署名鍵を読めないときに止める範囲**。Hono に揃える。Next.js も組み立ての段階で鍵を読み、鍵を使わないエンドポイントも止める。Route Handler は `signingKeysUnavailable()` の 503 で応答し、ページは HTTP のステータスを選べないので `error-view.tsx` のエラー画面を描画して止める。
3. **dynamic-client-registration**。ヘッダーで確かめるステップ `[check-request-headers]` を分け、step を一つ足す。
4. **共有側のファイルの一本化**。今回は考えない。二つのツリーに同じ内容を置き、lint で一致を検査するところまでにする。

## 採らなかった案

- **API 系のブロックを持つ関数を、一つの共有ファイルにまとめる**。本文は Hono と Next.js で同じになるが、CLI のブロック編集と地図の根は「Hono は `pipeline.ts`、Next.js は `route.ts`」を前提にしている。ステップが揃った後の別の判断にする。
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
4. Next.js では、署名鍵を読めないとき、鍵を使わないエンドポイントも止まる（移行した Route Handler とページから順に揃う）。
5. `sessionResolver` オプションが受け取る値が、`Request` から `SessionRequestInput` に変わる。生成コードに独自のリゾルバを渡している利用者に影響する。
6. 機能の `context` フックの入力が、`c` から「そこまでに組み立てた依存」に変わる。
7. Express と Fastify の `WebContext` から、縁が使わない Hono 互換のメソッド（`c.req.text()`、`c.req.parseBody()`、`c.text()`、`c.html()`、`c.redirect()`）が無くなる。

## 検査

規則は lint（`.github/scripts/lint-provider-layers.mjs`、`pnpm run lint`）が検査する。
規則と理由は [design-change-trail-and-decision-cases.md](design-change-trail-and-decision-cases.md) の「貢献者に課す規則」に書いた。
まだ規則を満たさないファイルは `.github/scripts/provider-layers-allowlist.json` に載り、違反がなくなったファイルが載ったままなら検査が落ちる。

## 進み具合

Hono のツリーは、すべてのエンドポイントと機能がこの形になっていて、許可リストに Hono の共有側のファイルは無い。
Express と Fastify の出力は、Hono のツリーから今までどおり作る。

Next.js のツリーは、まだこの形になっていない。
`route.ts` はブロックを直接書いたままで、`_oidc-provider/` の下のファイルは Hono の共有側と別の内容である。
先に揃えたのは、セッションのリゾルバが受け取る値だけである（`session.ts` と `resolvers.ts` は Hono と同じ内容で、`authorize/route.ts` は `sessionRequestInputOf(request, edge)` を渡し、`provider.ts` が既定の `customSessionRequestInputOf()` を持つ）。
許可リストに載っているのは、この未移行の分である。

- `shared-file-missing`、`shared-file-differs`、`shared-file-unpaired`：Hono の共有側のファイルが Next.js に無い、内容が違う、Next.js にだけある
- `framework-type`、`framework-import`：`_oidc-provider/` の下の関数が `Request` / `Response` を受け渡す、`next/*` を import する
- `step-order`：Hono の `pipeline.ts` と step id の並びが違う、または対応する `endpoint.ts` 付きの Route Handler が無い

Next.js を移すときは、`provider.ts` が `ProviderDependencies` と `ProviderEdge` を返すようにし、`route.ts` のブロックを Hono と同じステップ関数の呼び出しに変え、`setResponseHeader()`（`WeakMap`）を `responseHeaders` に置き換える。
移したファイルは、許可リストから消す。

移す前に決めることが二つある。
どちらも、共有側のファイルを二つのツリーで同じ内容にするために要る。

- **機能のフック**。共有側のステップは `features/feature.ts` のフック（`discoveryOf()`、`tokenGrantsOf()` など）と `features/enabled.ts` を import する。Next.js は別の形のフック（`_oidc-provider/feature.ts`、`features.ts`）を持つので、同じ相対パスに、ルートの登録を除いた同じ名前のフックを置く必要がある。ディスカバリーのステップもここを通るので、Next.js では「依存とレスポンスだけの最小の例」が単独では成り立たない。
- **モジュール直下の状態**。Next.js は Route Handler とページ・Server Action でモジュールを別々に読み込むので、Next.js のツリーは、共有したい状態を `shared()`（`globalThis`）に置いている（`features/dpop/nonce.ts` の鍵、`features/jarm/config.ts` などの設定）。Hono のツリーの同じファイルはモジュール変数に置く。同じ内容にするには、状態を依存（`ProviderDependencies`）へ移すか、両方のツリーで同じ置き方にする。
