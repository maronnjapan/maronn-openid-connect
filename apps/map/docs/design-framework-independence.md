# Provider のロジックをフレームワークから引きはがす

## 目的と到達点

フレームワークを替えるときに書き直すのを「縁」だけにする。
Provider のロジックは、どのフレームワークでも同じ関数を呼び、Hono のコンテキストや Next.js の `NextRequest` を知らない。

| 層 | 中身 | フレームワークへの依存 |
|---|---|---|
| 縁 | ルーティング、ハンドラー、リクエストの値の取り出し（マッパー）、レスポンスの組み立て、画面の描画、依存の組み立て | 許す |
| 共有 | ステップ、その下の関数、機能のロジック、ストア、リゾルバ | 許さない |
| core | プロトコルの処理 | 許さない |

共有と core の関数は、受信したリクエストと返すレスポンスについて、次のどれも引数に取らず、返さない。

- フレームワークのコンテキスト（Hono の `c`、`WebContext`、`NextRequest`）
- Web 標準の `Request`、`Response`、`Headers`、`FormData`

受け取るのは「型の付いた依存」と「取り出し済みの値」、返すのは「値」か「レスポンスの記述」だけである。
Web 標準の `Request` を受け取ってよいのは、マッパーとハンドラーまでとする。
送信側の `fetch` の応答（クライアントの `jwks_uri` や `request_uri` を取りに行くところ）は、受信したリクエストとレスポンスではないので対象にしない。

## 作り直す前の形

apps/hono/src（テストを除く）を正規表現で数えた概算である。

- `c: any` を受け取る関数は約 180 個（約 155 ファイル）あった。依存を読むだけ（`c.get`）のものが多く、リクエストを読むもの、レスポンスを書くものがそれに続く。
- リクエストから読むヘッダーは 8 種（`Cookie`、`Content-Type`、`Authorization`、`DPoP`、`Origin`、`Sec-Fetch-Site`、`Accept`、`Content-Length`）で、ほかは method、URL、本文、フォームの項目である。
- 処理の途中で付けるレスポンスヘッダーは `DPoP-Nonce` だけ、リクエストの中で `c.set` で持ち回る値は `dpopNonceCheckedAt` だけだった。
- Express と Fastify の出力は、Hono のコンテキストをまねた `WebContext`（web/web-router.ts）へ `Hono` を文字列で置き換えて作っている。
- Next.js は同じ処理を `route.ts` に直接書いていて、Hono と同じ相対パスのファイルでも内容が一致するのは一部だけだった。
- `c` が `any` なので、地図は `readContextKeys`（`c.set` の値から型を復元する）で型を補っていた。
- CLI のフロー文書は、`c.get()` の値のメソッドの呼び出しを、ステップの `meta` に手書きした `calls`（`'consentResolver.recordConsent'` など）で補っていた。

## 依存の渡し方

### 型

`dependencies.ts`（共有）に `ProviderDependencies` を置く。
中身は、`setRequestContext()` が `c.set()` していた値（設定、用途ごとの署名鍵、ストア、リゾルバ、`outboundFetch` など）で、キーの名前は変えない。
`views` は画面の部品なので入れず、縁に残す。
機能は、`config` と同じく `declare module` で自分の値を足す。

### 受け取り方

ステップと helper は、使う分だけを `Pick` で宣言する。

```ts
export async function selectTokenSigningKeys(
  deps: Pick<ProviderDependencies, 'tokenClientResolver' | 'signingKeys' | 'idTokenSigningKeys'>,
  authenticatedClientId: string,
) { … }
```

何を使うかがシグネチャに出て、コンパイラが検査する。テストは使う分だけを渡せる。
多くの依存を使う helper は依存の型に名前を付けて export し（`ClientAuthDependencies` など）、呼ぶ側は `&` で合成する。
ハンドラーは全体を持ち、同じ `deps` をどのステップにも渡す。

### 組み立て（縁）

- Hono は `setRequestContext()` が 1 つのオブジェクトを組み立てて `c.set('provider', deps)` し、取り出すのは `dependenciesOf(c)` だけにする。
- 縁だけが使う値（`ProviderEdge`）は、`Request` を受け取る利用者の関数を持つので `ProviderDependencies` に入れない。Hono は `c.set('providerEdge', edge)` に分けて置き、`edgeOf(c)` で取り出す。
- Next.js は `provider.ts` が同じ型の依存と `ProviderEdge` を返す。
- 署名鍵を読めないときは、どちらも組み立ての段階で止める。止める範囲は Hono に揃える（「決めたこと」の 2）。
- 機能の `context` フックは、`c` の代わりに「そこまでに組み立てた依存」を受け取る。
- DB の接続（`db/<kind>/instance.ts`、`createDatabase()`）と `storage` オプションは、実行環境の値が要るので縁に残す。
- 移行の間は、個別の `c.set()` も残した。下の helper を先に直したときは、未移行の呼び出し元が `dependenciesOf(c)` で渡した。個別の `c.set()` は、片付け（「進め方」の 5）で消した。

## リクエストの値の取り出し

### 入力の型はステップが持つ

リクエストの値を使うステップは、使う値だけの型を export する。値は加工しない生の値にする。

```ts
// endpoints/token/steps/parse-request.ts（共有）
export interface TokenRequestInput {
  contentType: string | null;
  authorization: string | null;
  /** 本文。読めなかったときは null。 */
  body: string | null;
}
```

メディアタイプの正規化、Bearer の切り出し、Cookie の解析、重複したパラメータの検査、どのエラーで応答するかの決定は、今までどおりステップがする。

### マッパー（縁）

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

- 置き場所は、base が pipeline の隣の `request.ts`、機能が `features/<id>/request.ts` である。今の import 境界の lint をそのまま満たす。
- マッパーは値を取り出して返すだけにする。検証、依存の参照、`throw` を書かない。
- 既定の組は Web 標準の `Request` 用を 1 つだけ書き、Hono（`c.req.raw`）、Express、Fastify、Next.js の Route Handler で使い回す。
- Next.js のページと Server Action は `Request` を持たないので、`cookies()` / `headers()` / `searchParams` / `FormData` から同じ型を返すマッパーを別に書く。
- `Request` を持たないフレームワークが来たら、そのフレームワーク用の組を足す。戻り値の型はステップが決めているので、足りない値はコンパイラが示す。

### 本文を読む位置

- 本文を読むのは 1 リクエストに 1 回、今の実装が読んでいる位置のブロックでする。
- 2 つのブロックが同じ本文を見る場合（userinfo の Bearer のステップと dpop のステップ）は、先に 1 度取り出してローカル変数で渡す。
- 本文より先にヘッダーで拒否している箇所は、順序を保つ。該当するのは dynamic-client-registration で、ヘッダーの検査を新しいステップ `[check-request-headers]`（RFC 7591 §3.1）に分け、本文を読む `[parse-request]` の前に置く。`Content-Length` は偽れるので、`[parse-request]` の本文のバイト数による上限の判定は残す。

### セッションを探す値

authorize の `[reuse-session]` と `[authenticate-silently]` は、`sessionResolver` に `Request` ではなく取り出し済みの値（`SessionRequestInput`、既定は `{ cookie }`）を渡す。
Cookie 以外の値でセッションを探す利用者は、次の 3 つで値を足す。

1. `declare module` で `SessionRequestInput` に項目を足す。
2. その値を `Request` から取り出す関数（`customSessionRequestInputOf`）を渡す。Hono は `createApp()` / `applyOidc()` のオプション、Next.js は `provider.ts` の同じ名前の関数である。
3. その値を読むリゾルバを `sessionResolver` に渡す。

項目を足したのに取り出す関数を渡していなければ、型検査で落ちる。
`cookie` は利用者の関数の値で上書きできない（既定のリゾルバが読む値を保つため）。

`SessionRequestInput` は共有側の `session.ts` に置き、取り出す関数は縁の `edge.ts` の `ProviderEdge` に置く。
取り出す関数は `Request` を受け取るので、ステップに渡す依存（`ProviderDependencies`）には入れない。
Hono は `setRequestContext()` が依存の隣に `ProviderEdge` を入れ、`/authorize` の `page.ts` が `edgeOf(c)` で取り出して処理本体に渡す。
Next.js は `provider.ts` の `edge` が `ProviderEdge` を持ち、`authorize/route.ts` の Route Handler が `dependencies()` の依存と一緒に処理本体（`authorize()`）に渡す。
処理本体のブロックは、マッパー（`endpoints/authorize/request.ts` の `sessionRequestInputOf()`）で、利用者の関数の値の後に `Cookie` ヘッダーを入れた値を作り、ステップに渡す。

## レスポンス

- ステップは `Response` を作らず、記述（`EndpointResponse`。`status`、`headers`、`body` か `text`）を返す。
- `respond` / `respond-error` のステップは、記述を仕上げる純粋な関数になる（no-store、`WWW-Authenticate` など）。
- dispatch 系のステップは、`Response | undefined` の代わりに `EndpointResponse | undefined` を返す。
- `DPoP-Nonce` は、ハンドラーが持つ `responseHeaders` に書く。Hono の `c.header()` と Next.js の `WeakMap<Request, …>` を置き換える。
- `dpopNonceCheckedAt` は、前の dpop ブロックの戻り値にして、後の dpop ブロックへ引数で渡す。
- 記述からフレームワークのレスポンスを作る関数は、フレームワークごとに 1 つだけ置く（Hono: `sendResponse()`、Next.js: `toResponse()`）。
- Hono の `sendResponse()` は、必ず `c.header()` と `c.json()` / `c.body()` で作る。この OP の CORS ミドルウェア（cors.ts）は `next()` の前に `c.header()` でヘッダーを付けるので、ハンドラーが `new Response()` を返すとそのヘッダーが落ちる（hono 4.13.13 で確認した）。
- リダイレクト、Cookie の書き出し、HTML の描画は縁に残す。authorize は、ステップが結果（リダイレクト先、form_post、エラー画面）を値で返し、縁が描画する。

## ハンドラーの形

```ts
// endpoints/token/pipeline.ts（縁）
tokenApp.post('/', async (c) => {
  const responseHeaders: ResponseHeaders = {};
  return sendResponse(c, await token(dependenciesOf(c), c.req.raw, responseHeaders), responseHeaders);
});

async function token(deps: ProviderDependencies, request: Request, responseHeaders: ResponseHeaders): Promise<EndpointResponse> {
  try {
    // [parse-request] トークンリクエストを解析する — RFC 6749 §4.1.3 / §3.2
    const { params, authorization } = parseTokenRequest(await tokenRequestOf(request));
    // …
    // [respond] 応答する（no-store） — RFC 6749 §5.1
    return respondToken(tokenResponse);
  } catch (error) {
    return respondTokenError(error);
  }
}
```

- Hono を知っているのは、登録の数行と `dependenciesOf()` / `edgeOf()` / `sendResponse()` だけになる。これらと型の再 export は `endpoints/handler.ts`（縁）にまとめる。
- ブロックを持つ関数は `request` をマッパーへ渡すだけなので、Hono と Next.js で本文が同じになり、フレームワークなしでテストできる。
- authorize のブロックを持つ関数だけは、`ProviderEdge` も引数で受け取る。
- 機能のブロックが使うのは、ローカル変数と自分の機能の import だけなので、owner block の lint を満たす。
- 画面系は `pipeline.ts` が処理、`page.tsx` が縁に分かれている。`prepareLogin(c)` / `submitLogin(c, input)` は `prepareLogin(deps, request)` / `submitLogin(deps, request, input)` にし、ブロックはリクエストの値をマッパーで読む。フォームの値は、今までどおり縁が読んで `input`（`LoginSubmission`）で渡す。ステップが同じになるので、Next.js のページと Route Handler からも同じステップを同じ順で呼べる。
- 機能がログイン画面に足すログイン方法（Google でのログイン）は、表示内容を返す `describe(deps, input)`（共有）と、それを描画する `render()`（縁）に分ける。`describe-login-screen` のステップは表示内容だけを返し、`page.tsx` がログイン方法の `render()` で描画する。

## Next.js

- `route.ts` に直接書いてあるブロックを、Hono と同じステップ関数の呼び出しに変える。marker と step id は Hono と同じ並びにする。
- 共有側のファイルは、`_oidc-provider/` の下に Hono と同じ相対パスで置き（`endpoints/<endpoint>/steps/` を含む）、両方のツリーに同じ内容を置く。lint が一致を検査する（import の拡張子の差は正規化する）。
- 依存は `provider.ts` のモジュール変数を直接 import せず、`ProviderDependencies` として受け取る。
- `[load-signing-keys]` のブロックは組み立てに移り、Hono と並びが揃う。
- 署名鍵を読めないときは、Hono と同じく、鍵を使わないエンドポイントも止める。Route Handler は 503（本文も Hono と同じ）で、ページ（login、consent）は HTTP のステータスを選べないので `error-view.tsx` のエラー画面を描画して止める。
- `setResponseHeader()`（`WeakMap`）は `responseHeaders` に置き換える。CORS は今の `withCors()` のままにする。
- `next/*` を import してよいのは縁のファイル（`route.ts`、ページとビューの `*.tsx`、Server Action、`provider.ts`、`http.ts` など、lint-layers が縁とするもの）に限り、ページ用のマッパーは型だけを import する。

## core

受信したリクエストを受け取る core の API は、`SessionResolver.resolve(request: Request)` と `resolvePromptNoneSession(…, request: Request)` の 2 つだけである。
両方に型引数を足す（`SessionResolver<TInput = Request>`、`resolvePromptNoneSession<TInput>(…, input: TInput)`）。
既定値があるので core の既存の利用者は壊れない。アプリは `TInput` を `SessionRequestInput` にし、`Request` を渡さない。

## CLI、地図、テスト

- CLI のブロックの編集は marker、step の `produces`、endpoint の `initial` で動いており、`c` の形には依存しない。名前付きの関数の中にブロックを置く形は userinfo に前例がある。
- `dependenciesOf()`、`edgeOf()`、`sendResponse()` は Express / Fastify でも動く必要があるので、引数を構造的な型で受け、`Hono` から `WebRouter` への置換だけで済む形にする。`WebContext` の Hono 互換のメソッドは、片付け（「進め方」の 5）で、縁が使う分だけに減らした。
- 地図の根の決め方は変えない。解析は、marker のブロックを持つ関数をエンドポイントの根にする。ブロックを名前付きの関数へ移したエンドポイントは、その関数が根になる（Hono の userinfo の `userinfo()` と authorize の `processAuthorizationRequest()`、Next.js のディスカバリーの `discovery()` など）。根の木にステップのブロックが並ぶので、/token のグラントの選択肢のように、根の木を読む表示と検査はそのまま使える。
- ルートの登録（`app.get('/', (c) => sendResponse(c, …))`）は根の外に出るので、名前で渡す登録（userinfo、authorize）と同じく、理由付きの追えない配線として地図に残る。配線の監査（scripts/check-wiring-audit.mjs）では、移したエンドポイントごとに「追えた」が 1 つ減り、「追えない」が 1 つ増える。登録を根に含める解析（framework の入口を含む解析）は、根の木からブロックが外れるので採らない。
- `deps.x.method()` は型の付いたメンバー呼び出しになり、`c.get('x')` で読んでいた値の型不明の診断はなくなった。PR ごとに `MAP_BASE=origin/main pnpm run build:map` で前後を比べ、各エンドポイントの根から core への到達が減らないことを確かめる。手書きの `calls` は、地図の辺ではなく CLI のフロー文書が読むだけだったので、片付けで消した。
- `readContextKeys` は、`c.get()` が main から無くなった後の PR で消す。
  片付けの時点で消して地図を作り直すと、今のコードの地図は、`headers.get('content-length')` のような `.get()` の呼び出しを `c.get()` と取り違えていた誤った診断（core の `fetchClientJwkSet`、`resolveClientJwksTtlSeconds`、`fetchRequestObjectByReference`）が消えるほかは変わらなかった。
  ただし、PR の地図は base の木も head の解析で読む。
  base が `c.get()` を使う間に消すと、変更前の側で、`c.get()` から取り出したストアとリゾルバのメンバーへの呼び出しの行き先が分からなくなる（この時点で 39 の関数の 53 の行き先）。
  すると、変更の地図は `deps.x.method()` の呼び出しを置き換えではなく追加と数え、到達の前後の比較もその分だけ弱まる。
  消す PR では、消す前と後の地図で、関数の木が上の 3 件のほかは同じことを確かめる。
- ステップのテストは、依存のオブジェクトと値を直接渡す。`contextOf()` / `providerContext()` は、インメモリ DB の上に依存を組み立てる `providerDependencies()` に置き換える。コンテキストを読むのは縁だけなので、画面のテストは `setRequestContext()` と同じくビューだけを入れたコンテキスト（`viewsContext()`）で描き、`setRequestContext()` と `dependenciesOf()` のテストは Hono の `Context` をその場で作る。`app.request()` を通す既存のテストと E2E は変えず、振る舞いが変わっていないことの確認に使う。

## 型付きの依存と、地図の到達

[design-traceable-wiring.md](design-traceable-wiring.md) は「context 全体を型付き DI にする (b2)」を単独では採らないとした。
型を付けても、地図が値の構築元まで届くわけではないからである。
今回は目的が違う（フレームワークからの分離）ので (b2) の形を採る。
構築元への到達は今までどおり (b1)（振る舞いを endpoint が呼ぶ helper に置く）と (a3)（型付き member/callback の橋と診断）で確かめ、型付きの依存を到達の根拠にしない。
`deps.clientResolver.findClient()` が型で解けても、それはインターフェースのメンバーへの辺であり、どの実装が組み立てられたかは (a3) の橋と配線の診断が示す。

## 比較して採らなかった案

| 案 | 採らない理由 |
|---|---|
| 全ヘッダーを入れた独自のリクエストオブジェクトを作り、ステップへ渡す | ステップの中で値を取り出す形に戻り、何を読むかがシグネチャに出ない |
| セッションのリゾルバに `Request` を渡す道を残す | 共有側に `Request` の例外ができる。Cookie 以外の値は `SessionRequestInput` に足せば渡せる |
| API 系のブロックを持つ関数を 1 つの共有ファイルにまとめる | 本文は Hono と Next.js で同じになるが、CLI のブロック編集と地図の根は「Hono は `pipeline.ts`、Next.js は `route.ts`」を前提にしている。ステップが揃った後の別の判断にする |
| Next.js 側のファイルを Hono のツリーから生成する | 今回は lint の一致検査までにする。生成するかは別に決める |
| ルーティング、CORS、405、Cookie の書き出し、HTML とリダイレクトを共通化する | フレームワークの得意な形が違い、縁に残しても書き直す量は小さい |
| Hono の `sendResponse()` で `new Response()` を返す | ミドルウェアが `c.header()` で付けたヘッダーが落ちる |
| 本文の読み取りに Hono の `c.req.text()` のキャッシュを使う | マッパーを Web 標準の `Request` に揃えられない。前段で本文を読むミドルウェアが必要になったら、Hono 用のマッパーだけを `c.req` 経由に差し替える |

`operator.ts` は抽出の対象外なので、この設計の対象にしない。

## 検査と規則

`.github/scripts/lint-layers.mjs`（AST。`pnpm run lint`）で次を検査する。

1. 共有側のファイルは `hono*` / `next*` を import しない。
2. 共有側の関数は、`any` のコンテキスト、`Context`、`WebContext`、`NextRequest`、`NextResponse`、`Request`、`Response`、`Headers`、`FormData` を引数にも戻り値にも持たない。
3. マッパー（`request.ts`）は `throw` を書かず、型以外を import しない。
4. 両方のツリーにあるエンドポイント（`endpoint.ts` の `path` で対応させる）は、step id の並びが Hono と Next.js で一致する。両方のツリーの同じパスにある共有側のファイルとマッパーは、内容が一致する（相対 import の `.js` の差は除く）。

どのファイルが縁かはパスで決まる。ハンドラー（Hono の `pipeline.ts`・`page.ts`、Next.js の `route.ts` と Server Action）、`endpoint.ts`、マッパー（`request.ts`）、画面と応答（`*.tsx`、Hono の `pages/`、Next.js の `http.ts`・`html.ts` と、Route Handler が HTML で返す画面の `screens.ts`）、組み立て（Hono の `app.ts`・`apply.ts`・`cors.ts`・`endpoints/handler.ts`、Next.js の `provider.ts`、`db/` の接続、機能の登録の `feature.ts`・`enabled.ts`、`Request` を受け取る利用者の関数を持つ `edge.ts`）が縁で、ほかは共有側である。
Next.js は Route Handler から React を描画しないので、Route Handler が返す画面（device、CIBA、RP-Initiated Logout）は `screens.ts` が HTML で描き、Hono の `views.tsx` と `page.tsx` の応答に当たる縁として扱う。
`screens.ts` は、ステップが返した結果を画面と応答にするだけにし、ストアを読むなどの処理はステップに置く（CIBA の保留中の一覧は、ステップが `listPendingRequests()` で作り、`screens.ts` の `pendingRequestsScreen()` は受け取った一覧を描くだけである）。
Next.js の `_oidc-provider/` の外にあっても、縁でないファイルは共有側として検査し、横展開（「進め方」の 4）で `_oidc-provider/` の共有のファイルか縁に移した（`authorize/response-mode.ts` は同意画面の横展開で `_oidc-provider/endpoints/authorize/response-mode.ts` に移した。`cookies()` で OP のセッションを始めていた `login/session.ts` は、Google でのログインの横展開で、コールバックがログインのステップを呼ぶようになって消した）。
検査は引数と戻り値に書かれた型の名前を読むので、別名の型や、別に宣言したインターフェイスのプロパティに入れた `Request` は見ない。
送信側の `fetch` の応答を引数に取る関数（クライアントの `jwks_uri` を読むところ）は core に置き、共有側は `fetch` を渡すだけにする。

移行の間は、未移行のファイルを `.github/scripts/lint-layers.allowlist.json` に規則ごとに載せた。違反がなくなったファイルが載ったままなら失敗にするので、許可リストは減る方向にしか動かない。許可リストは片付け（「進め方」の 5）で空になった。新しい違反は載せずに直す。
規則と理由は [design-change-trail-and-decision-cases.md](design-change-trail-and-decision-cases.md) の「貢献者に課す規則」に書く。
既存の lint は次のように変えた。

- `lint-import-boundaries.mjs`: Hono の pipeline が import してよいものに `endpoints/handler` を足した。Next.js の機能の一覧を `_oidc-provider/features/enabled.ts` に移したので、一覧が機能の `feature.ts` を import してよい規則もそのパスに当てた。Next.js の `endpoint.ts` と `route.ts` の marker の照合から、自分の marker を持たない `calledFrom` のステップを外した。
- `lint-function-docs.mjs`: ステップの手書きの `calls` を消したので、それを検査する `step-calls` の規則も消した。

## 進め方

1 つの変更は 1 つの目的にし、Hono を変えたら対になる Next.js の変更を続ける。
変更ごとに samples を CLI で再生成し、`apps/map/changes/` に意図を書く。

1. 土台（Hono）: `dependencies.ts`、`dependenciesOf()`、`setRequestContext()` での組み立て、機能の `context` フックの入力、`EndpointResponse`、`ResponseHeaders`、`sendResponse()`、`endpoints/handler.ts`、テスト支援の `providerDependencies()`
2. 実証: discovery と jwks、token の base、token の機能ブロック（dpop と dispatch の 6 種）、Next.js の同じ 3 エンドポイント。ここで CLI matrix と地図の前後の比較を通し、形を確定する
3. 検査: 上の lint、許可リスト、規則の文書
4. 横展開（下から上へ）: 複数のエンドポイントが使う helper、API、画面、authorize と core の `SessionResolver`
5. 片付け: 個別の `c.set()`、手書きの `calls`、`WebContext` の余分なメソッド、Next.js の `WeakMap`、テスト支援の `contextOf()` / `providerContext()` を消し、許可リストを空にする。`readContextKeys` は、片付けが main に入った後の PR で消す（「CLI、地図、テスト」を参照）

## 挙動が変わる点

1. Content-Type で拒否するリクエストでも、本文を先に読む。応答は変わらない。dynamic-client-registration は除く（`[check-request-headers]` が本文より前に拒否する）。
2. 本文は `Request` から直接 1 回だけ読むので、Hono の `c.req.text()` のキャッシュを通らない。provider の前段に本文を読むミドルウェアを置く構成では読めなくなる。
3. dynamic-client-registration に step（`[check-request-headers]`）が 1 つ増え、生成コードの marker と graph に出る。応答と、本文を読む前に拒否する順序は変わらない。
4. Next.js では、署名鍵を読めないとき、鍵を使わないエンドポイント（login、consent、revoke、PAR、device、CIBA など）も止まる（Hono と同じ）。Route Handler は 503 を返し、ページはエラー画面を描画する（ステータスは 503 にならない）。
5. `sessionResolver` オプションが受け取る値が、`Request` から `SessionRequestInput` に変わる。生成コードに独自のリゾルバを渡している利用者に影響する。
6. 機能の `context` フックの入力が変わる。
7. 型が付くので、`any` に隠れていた型の不整合が出る可能性がある。

## 決めたこと

1. セッションのリゾルバ: core に型引数を足し、アプリは `Request` を渡さない。既定は Cookie だけにし、Cookie 以外の値は、利用者が型と取り出す関数を足して渡せるようにする。`Request` を共有側に残す例外を作らずに、Cookie 以外でセッションを探す使い方にも対応するためである。
2. 署名鍵を読めないときに止める範囲: Hono に揃える。Next.js も組み立ての段階で鍵を読み、鍵を使わないエンドポイントも止める。
3. dynamic-client-registration: ヘッダーで確かめるステップ `[check-request-headers]` を分け、step を 1 つ足す。
4. 共有側のファイルの一本化（Next.js 側を Hono のツリーから生成すること）: 今回は考えない。
