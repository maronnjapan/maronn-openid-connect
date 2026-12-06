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

## discovery <!-- hono:oidc-provider/endpoints/discovery/pipeline.ts#discovery -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:discovery -->
ディスカバリーのブロックを、依存を受け取り応答の記述を返す関数に移す。
ルートは `dependenciesOf()` で依存を取り出し、`sendResponse()` でルーターのレスポンスにするだけになる。
Next.js の Route Handler が同じステップを同じ並びで呼べるようにするためで、メタデータの中身とキャッシュの指定は変えない。
地図の根は、ブロックを持つこの関数になる（userinfo の `handler` と同じ形）。
ルートの登録の行は根の外に出るので、名前で渡す登録と同じく、理由付きの追えない配線として残る。

<!-- 関連するテスト（134）: should publish the discovery document of the ISSUER / should let HEAD through on an endpoint that allows GET / should keep Access-Control-Allow-Origin * on Discovery and JWKS when corsOrigins is configured / should serve the Discovery and JWKS documents on the configured issuer / should serve the discovery document of the provider with the configured issuer / should leave the headers of the features out of the public documents / should answer 200 with the metadata as JSON cacheable for 3600 seconds / should answer the metadata of the provider and its enabled features on the configured issuer / should build the issuer and every endpoint on another configured issuer / should advertise the algorithms of the registered ID Token and UserInfo key sets ほか 124。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: `app.request()` を通すエンドポイントのテストは、移す前と同じ応答を返すことの確かめに使うので変えない。ステップのテストは、依存と値を直接渡す形に変えた。

## buildDiscoveryMetadata <!-- hono:oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

<!-- 自動要約: 宣言を `buildDiscoveryMetadata(c, input)` から `buildDiscoveryMetadata(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:discovery -->
リクエストコンテキストではなく、使う依存（`config`）だけを受け取る。
何を読むかがシグネチャに出るので、テストは設定だけを渡せる。

## collectAdvertisedSigningKeys <!-- hono:oidc-provider/endpoints/discovery/steps/collect-signing-algorithms.ts#collectAdvertisedSigningKeys -->

<!-- 自動要約: 宣言を `collectAdvertisedSigningKeys(c)` から `collectAdvertisedSigningKeys(deps)` に変えた / 処理 `const idTokenSigningKeys = deps.idTokenSigningKey…`: 式を書き換えた / 繰り返し `const userinfoSigningAlgValues = […]`: `userinfoSigningKeyArr` を `deps` に変えた / 繰り返し `const userinfoSigningAlgValues = […]`: `userinfoSigningKeys.` を足した / 処理 `const idTokenSigningKeys = idTokenSigningKeyArr.m…` を消した / 処理 `const userinfoSigningKeyArr = (c.get('userinfoSig…` を消した -->
<!-- 届く先: hono:discovery -->
用途ごとの鍵の集合を依存から読む。
依存の組み立てが必ず鍵の集合を入れるので、コンテキストに値がないときの空の配列への置き換えは要らなくなった。

## respondDiscovery <!-- hono:oidc-provider/endpoints/discovery/steps/respond.ts#respondDiscovery -->

<!-- 自動要約: 宣言を `respondDiscovery(c, metadata)` から `respondDiscovery(metadata)` に変えた / `return { status, body, headers }`: 式を書き換えた / 処理 `c.header('Cache-Control', 'public, max-age=3600')` を消した / JSDoc を変えた -->
<!-- 届く先: hono:discovery -->
フレームワークのレスポンスを作らず、ステータス、本文、`Cache-Control` を記述として返す。
レスポンスにするのは縁の `sendResponse()` で、CORS のミドルウェアが付けたヘッダーも残る。

## publishJwks <!-- hono:oidc-provider/endpoints/jwks/pipeline.ts#publishJwks -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:jwks -->
JWKS のブロックを、依存を受け取り応答の記述を返す関数に移す。
鍵の集合が空のときや鍵を書き出せないときに 500 の `server_error` で応答する振る舞いは、記述として同じ値を返す形で保つ。
地図の根は、ブロックを持つこの関数になる。

<!-- 関連するテスト（13）: should keep Access-Control-Allow-Origin * on Discovery and JWKS when corsOrigins is configured / should serve the Discovery and JWKS documents on the configured issuer / should answer 503 server_error when the signing keys cannot be loaded / should answer 200 with the JWK Set as JSON cacheable for 3600 seconds / should publish the public half of the signing key / should publish each key of the signing, ID Token and UserInfo key sets once, in that order / should answer 500 server_error when a registered public key cannot be exported / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider / should complete Authorization Code Flow with separate E2E client and resource server ほか 3。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: `app.request()` を通すエンドポイントのテストは、移す前と同じ応答（500 の `server_error` を含む）を返すことの確かめに使うので変えない。ステップのテストは、依存と値を直接渡す形に変えた。

## collectPublishedKeys <!-- hono:oidc-provider/endpoints/jwks/steps/collect-public-keys.ts#collectPublishedKeys -->

<!-- 自動要約: 宣言を `collectPublishedKeys(c)` から `collectPublishedKeys(deps)` に変えた / `return […]`: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:jwks -->
用途ごとの鍵の集合を依存から読む。
依存の組み立てが必ず鍵の集合を入れるので、値がないときの空の配列への置き換えは要らなくなった。

## respondJwks <!-- hono:oidc-provider/endpoints/jwks/steps/respond.ts#respondJwks -->

<!-- 自動要約: 宣言を `respondJwks(c, jwks)` から `respondJwks(jwks)` に変えた / `return { status, body, headers }`: 式を書き換えた / 処理 `c.header('Cache-Control', 'public, max-age=3600')` を消した / JSDoc を変えた -->
<!-- 届く先: hono:jwks -->
フレームワークのレスポンスを作らず、ステータス、本文、`Cache-Control` を記述として返す。
レスポンスにするのは縁の `sendResponse()` である。
