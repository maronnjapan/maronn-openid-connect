# Provider のロジックをフレームワークから引きはがす

ステップと helper が Hono の `c` を受け取らず、依存のオブジェクトとリクエストから取り出した値を引数で受け取り、応答の記述を返す形へ移す。
フレームワークを知っているのは縁（ルートの登録、`setRequestContext()`、`dependenciesOf()`、`sendResponse()`、リクエストのマッパー）だけにし、Next.js が同じステップを呼べるようにする。
設計と比較した案は apps/map/docs/design-framework-independence.md に置く。

## createBaseProviderDependencies <!-- hono:oidc-provider/app.ts#createBaseProviderDependencies -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
どの OP にもある依存を、リクエストコンテキストに入れずに一つのオブジェクトとして組み立てる。
Next.js の `provider.ts` も同じ型を返せるよう、組み立てを `c.set()` から切り離す。
オプションで渡したリゾルバとストアが `db/` のものより優先される順は変えない。

## createProviderDependencies <!-- hono:oidc-provider/app.ts#createProviderDependencies -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
機能が加える依存を重ねた、ステップに渡す依存の全体を返す。
機能のフックは `features/enabled.ts` の順に適用し、後の機能が前の値を上書きできる点は変えない。

## loadSigningKeys <!-- hono:oidc-provider/app.ts#loadSigningKeys -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
署名鍵の読込みと検証を組み立てから分け、Hono と Next.js の縁が同じ規則（ID トークンの集合には RS256 を求める）で止められるようにする。

## resolveProviderStores <!-- hono:oidc-provider/app.ts#resolveProviderStores -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: なし -->
リクエストコンテキストの型を `any` で受けず、縁から渡される不透明な値として扱う。
`storage` の関数と `createDatabase()` に渡すだけで、中は読まない。

## setRequestContext <!-- hono:oidc-provider/app.ts#setRequestContext -->

<!-- 自動要約: 処理 `let signingKeys`: `SigningKey[]` を `ProviderSigningKeys` に変えた / `options.signingKeyProvider.getSigningKeys()` の呼び出し を `loadSigningKeys()` の呼び出し に置き換えた / 処理 `const idProvider = options.idTokenSigningKeyProvi…` を消した / `idProvider.getSigningKeys()` の呼び出し を消した / 処理 `const uiProvider = options.userinfoSigningKeyProv…` を消した / `uiProvider.getSigningKeys()` の呼び出し を消した -->
<!-- 届く先: なし -->
組み立てを `createProviderDependencies()` に任せ、結果を `c.set('provider', …)` で一つにまとめて入れる。
依存を引数で受け取るように移していないステップのため、移し終えるまで同じ値を名前ごとにも入れる。
署名鍵を読めないときに何も入れずに 503 を返す振る舞いは変えない。

## dependenciesOf <!-- hono:oidc-provider/endpoints/handler.ts#dependenciesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
ハンドラーが依存を取り出す口を一つにする。
`setRequestContext()` を通らずに呼んだときは、どの値が欠けたか分からない失敗にせず、その場で止める。

## sendResponse <!-- hono:oidc-provider/endpoints/handler.ts#sendResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
ステップが返す応答の記述（`EndpointResponse`）を、フレームワークのレスポンスにする唯一の場所にする。
CORS のミドルウェアが `next()` の前に付けたヘッダーを落とさないよう、必ず `c.header()` と `c.json()` / `c.body()` で作る。
`DPoP-Nonce` のようにハンドラーが持つヘッダーは、応答自身のヘッダーより優先する。

## applyContextOf <!-- hono:oidc-provider/features/feature.ts#applyContextOf -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 処理 `let deps = input.deps` を足した / 条件 `typeof context === 'function'`: `input` を `{ ...input, deps }` に変えた / `context()` の呼び出し: 引数の 式を書き換えた / 処理 `deps = { ...deps, ...values }` を足した / 繰り返し `for (const [name, value] of Object.entries(values…` を消した -->
<!-- 届く先: なし -->
機能のフックに `c` を渡さず、そこまでに組み立てた依存を渡し、重ねた結果を返す。
フックがリクエストコンテキストに書き込めなくなるので、機能が加えた値はすべて依存の型（`features/<id>/dependencies.ts`）に現れる。
