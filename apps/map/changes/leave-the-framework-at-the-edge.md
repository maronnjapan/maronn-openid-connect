# Provider のロジックをフレームワークから引きはがす

ステップと helper が Hono の `c` を受け取らず、依存のオブジェクトとリクエストから取り出した値を引数で受け取り、応答の記述を返す形へ移す。
フレームワークを知っているのは縁（ルートの登録、`setRequestContext()`、`dependenciesOf()`、`sendResponse()`、リクエストのマッパー）だけにし、Next.js が同じステップを呼べるようにする。
設計と比較した案は apps/map/docs/design-framework-independence.md に置く。
共有側がフレームワークを持ち込まないことと、Hono と Next.js が同じステップと同じファイルを使うことは `.github/scripts/lint-layers.mjs` が検査する。移していないファイルは `.github/scripts/lint-layers.allowlist.json` に載せ、移すたびに外す。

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
`storage` の関数の型（`ProviderStoresFactory`）は、共有の `store.ts` から縁の `app.ts` へ移し、引数をルーターのリクエストコンテキスト（`Context`）にした。共有のファイルの型が、フレームワークの値を `any` で受けないためである。
テストは依存だけを組み立てるときにリクエストコンテキストを渡さないので、ここでは `unknown` のまま受け取り、関数を呼ぶときに `Context` として渡す。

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

## verifyPresentedClientCredential <!-- hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential -->

<!-- 自動要約: 宣言を `verifyPresentedClientCredential(c, client, presented, endpointPath)` から `verifyPresentedClientCredential(deps, client, presented, endpointPath)` に変えた / `await verifyPrivateKeyJwtAssertion()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:token, hono:introspection, hono:revocation, hono:par, hono:device-authorization, hono:backchannel-authentication -->
クライアントを認証する六つのエンドポイントが共有する helper を、リクエストコンテキストではなく、使う依存（`ClientAuthDependencies`）を受け取る形にする。
token を依存の上で動かす前に、下の helper を先に移す。
まだ `c` を受け取るエンドポイントのステップは `dependenciesOf(c)` で同じ依存を渡すので、確かめる内容と順序は変わらない。

## verifyPrivateKeyJwtAssertion <!-- hono:oidc-provider/client-auth.ts#verifyPrivateKeyJwtAssertion -->

<!-- 自動要約: 宣言を `verifyPrivateKeyJwtAssertion(c, client, clientAssertion, endpointPath)` から `verifyPrivateKeyJwtAssertion(deps, client, clientAssertion, endpointPath)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / 処理 `const jtiStore = deps.clientAssertionJtiStore`: 式を書き換えた / `loadClientAssertionKeys()` の呼び出し: 引数の `c` を `deps` に変えた / `getClientKeyResolver()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:token, hono:introspection, hono:revocation, hono:par, hono:device-authorization, hono:backchannel-authentication -->
`config`、`clientAssertionJtiStore` と、鍵を読むリゾルバの依存を、引数の型で示す。
アサーションを確かめる順序（`alg` とクレームを確かめてから鍵を読み、署名の後で `jti` を消費する）は変えない。

## getClientKeyResolver <!-- hono:oidc-provider/client-jwks-uri.ts#getClientKeyResolver -->

<!-- 自動要約: 宣言を `getClientKeyResolver(c)` から `getClientKeyResolver(deps)` に変えた / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `deps` を足した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `deps.clientKeyResolver` を足した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `{ fetch: deps.outboundFetch }` を足した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `c` を消した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `base` を消した -->
<!-- 届く先: hono:authorize, hono:token, hono:introspection, hono:revocation, hono:par, hono:device-authorization, hono:backchannel-authentication -->
素のリゾルバ（`clientKeyResolver`）と `outboundFetch` を依存から読む。
依存は機能の `context` フックを重ねた後のものなので、動的クライアント登録が置き換えたリゾルバも今までどおり使う。

## withRegisteredClientJwksUri <!-- hono:oidc-provider/client-jwks-uri.ts#withRegisteredClientJwksUri -->

<!-- 自動要約: 宣言を `withRegisteredClientJwksUri(c, base, options)` から `withRegisteredClientJwksUri(deps, base, options)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / `ClientJwksUriKeyOptions.findJwksUri` の実装: 引数の `c` を `deps` に変えた（2 箇所） / `ClientJwksUriKeyOptions.findJwksUri` の実装: 引数の `get('clientResolver')` を `clientResolver` に変えた（2 箇所） / JSDoc を変えた -->
<!-- 届く先: hono:authorize, hono:token, hono:introspection, hono:revocation, hono:par, hono:device-authorization, hono:backchannel-authentication -->
クライアントを、鍵を求められたときに依存の `clientResolver` で探す。
依存の組み立てが機能の値を先に重ねるので、呼ばれた時点の値を `c.get()` で読んでいたときと同じクライアントを見る。

## verifyDpopRequestProof <!-- hono:oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof -->

<!-- 自動要約: 宣言を `verifyDpopRequestProof(c, proof, target)` から `verifyDpopRequestProof(deps, proof, target)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / `await validateDpopProofNonce()` の呼び出し: 引数の 式を書き換えた / `dpopNonceKeyOf()` の呼び出し: 引数の 式を書き換えた / `await consumeDpopProofJti()` の呼び出し: 引数の 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:token, hono:userinfo, hono:par -->
token、PAR、UserInfo の DPoP proof の検査が共有する関数を、使う依存（`config`、`dpopNonceSecret`、`clientAssertionJtiStore`）だけを受け取る形にする。
検査の順序と、`jti` を署名とクレームを確かめた後で消費することは変えない。

## requireDpopNonce <!-- hono:oidc-provider/features/dpop/server-nonce.ts#requireDpopNonce -->

<!-- 自動要約: 宣言を `requireDpopNonce(c, server)` から `requireDpopNonce(deps, dpopHeader, server, responseHeaders)` に変えた / `readDpopProofHeader()` の呼び出し: 引数の 式を書き換えた / `return undefined`: `undefined` を足した / 処理 `const config = deps.config`: 式を書き換えた / `dpopNonceKeyOf()` の呼び出し: 引数の 式を書き換えた / `c.header()` を `responseHeaders['DPoP-Nonce'] = await i…()` に置き換えた -->
<!-- 届く先: hono:token, hono:par -->
次の nonce を `c.header()` で付けず、ハンドラーが持つレスポンスヘッダー（`responseHeaders`）に入れる。
`nonce` を受け付けた時刻もリクエストコンテキストに入れず、戻り値で返す。
後の DPoP proof の検査がその時刻を引数で受け取れば、リクエストの中で値を持ち回る `c.set()` が要らなくなる。
nonce を作る前に拒否する二つの場合（`DPoP` ヘッダーの形が違う、秘密が短い）に nonce を付けない順序は変えない。

## processEndSessionRequest <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

<!-- 自動要約: `idTokenHintJwks()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した / 条件 `jwks === undefined` を消した -->
<!-- 届く先: hono:logout -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`config`、`browserSessionStore`、`jwksProvider`、`idTokenSigningKeys`）と、`page.tsx` がリクエストから取り出した値（end_session リクエストのパラメータと、ブラウザが送った `Cookie` ヘッダー）を受け取る。Next.js の `/logout` の Route Handler からも同じステップを呼べるようにするためである。
`id_token_hint` を検証する鍵の集合は、依存を渡した `idTokenHintJwks()` が返す。`idTokenHintJwks()` が鍵の集合を必ず返すようになったので、鍵が無いときに投げる分岐は消した。判定、削除するセッション、返す結果は変わらない。

<!-- 関連するテスト（18）: should delete the session and clear its cookie for a valid hint of the session user / should redirect to the registered post_logout_redirect_uri with state appended / should show the completed screen instead of redirecting to an unregistered URI / should ask for confirmation and keep the session without an id_token_hint / should ask for confirmation for a valid hint of another user and keep the hint's redirect / should ask for confirmation without a redirect for a hint signed by another issuer / should ask for confirmation without a redirect when client_id is not the audience of the hint / should rethrow a failure of the JWKS provider / should answer 405 with the methods of a subpath a feature registered / should answer GET without a hint with the confirmation screen and its cookie, keeping the session ほか 8。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 鍵の集合を読めないときにエラーを投げ直すテストを含め、ログアウトの応答は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## idTokenHintJwks <!-- hono:oidc-provider/id-token-hint-jwks.ts#idTokenHintJwks -->

<!-- 自動要約: 宣言を `idTokenHintJwks(c)` から `idTokenHintJwks(deps)` に変えた / 条件 `deps.jwksProvider !== undefined`: `provider` を `deps.jwksProvider` に変えた / `return deps.jwksProvider()`: `provider()` を `deps.jwksProvider()` に置き換えた / `provider()` の呼び出し を `deps.jwksProvider()` の呼び出し に置き換えた / `return signingKeysToJwkSet(deps.idTokenSigningKey…`: 引数の `keys` を `deps.idTokenSigningKeys` に変えた / `signingKeysToJwkSet()` の呼び出し: 引数の `keys` を `deps.idTokenSigningKeys` に変えた -->
<!-- 届く先: hono:authorize, hono:token, hono:logout -->
`jwksProvider` と ID トークンの署名鍵を依存から読む。
依存の組み立て（`loadSigningKeys()`）が ID トークンの署名鍵を必ず入れるので、どちらも無いときに `undefined` を返す場合は無くなり、戻り値の型から `undefined` を外した。

<!-- 関連するテスト（184）: should answer 405 with Allow: POST for GET /token / should answer 405 with the methods of a subpath a feature registered / should answer the preflight of /token with the protected policy / should serve the token endpoint of the provider / should bring the method enforcement of the provider onto its paths / should redirect to the login screen of the issuer with the transaction cookie / should build the screen URL on the issuer rather than on the host of the request / should accept the authorization request as a form POST / should redirect to the consent screen with the transaction cookie when the signed-in End-User has not consented / should redirect the browser back to the client with the authorization code ほか 174。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: `id_token_hint` を検証するエンドポイントのテストは、移す前と同じ鍵で検証することの確かめに使う。

## token <!-- hono:oidc-provider/endpoints/token/pipeline.ts#token -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:token -->
トークンエンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。
ルートは `dependenciesOf()`、`c.req.raw` と、ハンドラーが持つ `responseHeaders` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。
dpop の機能の二つのブロックは、`DPoP-Nonce` を `responseHeaders` に入れ、nonce を受け付けた時刻を `dpopNonceCheckedAt` として後のブロックに渡す。リクエストコンテキストには何も入れない。
ブロックの並び、マーカー、機能のグラントが応答したら後のブロックを通らない形は変えない。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

## tokenRequestOf <!-- hono:oidc-provider/endpoints/token/request.ts#tokenRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:token -->
トークンリクエストから、ステップが読む値（`Content-Type`、`Authorization`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読み、`Content-Type` を確かめる前に読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parseTokenRequest()` が 500 の `server_error` にする。
投げずに生の値を返し、確かめるのはステップに任せる。

## buildTokenResponse <!-- hono:oidc-provider/endpoints/token/steps/build-token-response.ts#buildTokenResponse -->

<!-- 自動要約: 宣言を `buildTokenResponse(c, input)` から `buildTokenResponse(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`）だけを受け取る。
トークンレスポンスのボディの中身は変えない。

## issueAccessToken <!-- hono:oidc-provider/endpoints/token/steps/issue-access-token.ts#issueAccessToken -->

<!-- 自動要約: 宣言を `issueAccessToken(c, input)` から `issueAccessToken(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`）だけを受け取る。
発行するアクセストークンのクレームと有効期間は変えない。

## issueIdToken <!-- hono:oidc-provider/endpoints/token/steps/issue-id-token.ts#issueIdToken -->

<!-- 自動要約: 宣言を `issueIdToken(c, input)` から `issueIdToken(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`）だけを受け取る。
ID トークンを発行する条件とクレームは変えない。

## parseTokenRequest <!-- hono:oidc-provider/endpoints/token/steps/parse-request.ts#parseTokenRequest -->

<!-- 自動要約: 宣言を `parseTokenRequest(c)` から `parseTokenRequest(input)` に変えた / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `input.` を足した / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `?? ''` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `input.` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `?? ''` を足した / 条件 `input.body === null` を足した（失敗で抜ける） -->
<!-- 届く先: hono:token -->
リクエストコンテキストを受け取らず、マッパー（`tokenRequestOf()`）が取り出した値を受け取る同期の関数にする。
`Content-Type` を最初に確かめる順は変えない。ボディを読めなかったとき（`null`）は、投げて 500 の `server_error` にする。
ボディの解析、重複したパラメーターと `grant_type` を確かめる内容は変えない。

## persistAccessToken <!-- hono:oidc-provider/endpoints/token/steps/persist-access-token.ts#persistAccessToken -->

<!-- 自動要約: 宣言を `persistAccessToken(c, input)` から `persistAccessToken(deps, input)` に変えた / 処理 `const accessTokenStore = deps.accessTokenStore`: 式を書き換えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、`accessTokenStore`）だけを受け取る。
保存するレコードの中身は変えない。

## resolveTokenAcrAmr <!-- hono:oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr -->

<!-- 自動要約: 宣言を `resolveTokenAcrAmr(c, input)` から `resolveTokenAcrAmr(deps, input)` に変えた / 処理 `const acrResolver = deps.acrResolver`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`acrResolver`）だけを受け取る。
`acr` と `amr` を決める規則（`acrResolver` が無いときの扱いを含む）は変えない。

## resolveTokenSubject <!-- hono:oidc-provider/endpoints/token/steps/resolve-subject.ts#resolveTokenSubject -->

<!-- 自動要約: 宣言を `resolveTokenSubject(c, validatedRequest)` から `resolveTokenSubject(deps, validatedRequest)` に変えた / 処理 `const authCodeStore = deps.authCodeStore`: 式を書き換えた / `()` の呼び出し: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`authCodeStore`）だけを受け取る。
`AuthorizationCodeStorage.get()` の型は `subject` と `authTime` を持たない core の `AuthorizationCodeInfo` だが、認可のステップが保存するのはその二つを持つ `AuthorizationCodeData` である。`c.get()` の `any` で隠れていた食い違いが依存の型で表に出たので、読む値の型をこのステップの中で示す。ストレージの型は広げない。
サブジェクト、`auth_time`、`nonce` を取り出す順と値は変えない。

## respondTokenError <!-- hono:oidc-provider/endpoints/token/steps/respond-error.ts#respondTokenError -->

<!-- 自動要約: 宣言を `respondTokenError(c, error)` から `respondTokenError(error)` に変えた / `return respondToken(error.response)`: 引数 `c` を消した / `respondToken()` の呼び出し: 引数 `c` を消した（3 箇所） / `return respondToken({ status, body, headers })`: 引数 `c` を消した / `return respondToken({ status, body })`: 引数 `c` を消した / JSDoc を変えた -->
<!-- 届く先: hono:token -->
フレームワークのレスポンスを作らず、OAuth のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、`WWW-Authenticate` と、キャッシュさせないヘッダーは変えない。

## respondToken <!-- hono:oidc-provider/endpoints/token/steps/respond.ts#respondToken -->

<!-- 自動要約: 宣言を `respondToken(c, response)` から `respondToken(response)` に変えた / `return { ...response, headers }`: 式を書き換えた / 処理 `c.header('Cache-Control', 'no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / 繰り返し `for (const [name, value] of Object.entries(respon…` を消した / JSDoc を変えた -->
<!-- 届く先: hono:token -->
フレームワークのレスポンスを作らず、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。
レスポンスが指定したヘッダーが同じ名前なら優先する順は変えない。レスポンスにするのは縁の `sendResponse()` で、CORS のミドルウェアが付けたヘッダーも残る。

## selectTokenSigningKeys <!-- hono:oidc-provider/endpoints/token/steps/select-signing-keys.ts#selectTokenSigningKeys -->

<!-- 自動要約: 宣言を `selectTokenSigningKeys(c, authenticatedClientId)` から `selectTokenSigningKeys(deps, authenticatedClientId)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / 処理 `const signingKey = deps.signingKeys[0]`: `c` を `deps` に変えた / 処理 `const signingKey = deps.signingKeys[0]`: `get('signingKeys')` を `signingKeys` に変えた / 処理 `const idTokenSigningKeys = deps.idTokenSigningKeys`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`tokenClientResolver`、`signingKeys`、`idTokenSigningKeys`）だけを受け取る。
クライアントが登録した `id_token_signed_response_alg` で ID トークンの署名鍵を選ぶ規則は変えない。

## validateAuthorizationCodeGrant <!-- hono:oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts#validateAuthorizationCodeGrant -->

<!-- 自動要約: 宣言を `validateAuthorizationCodeGrant(c, params, authenticatedClientId)` から `validateAuthorizationCodeGrant(deps, params, authenticatedClientId)` に変えた / 処理 `const authorizationCodeResolver = deps.authCodeRe…`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`authCodeResolver`）だけを受け取る。
認可コードを確かめる内容と順序は変えない。

## redeemCibaRequest <!-- hono:oidc-provider/features/ciba/steps/dispatch-ciba.ts#redeemCibaRequest -->

<!-- 自動要約: 宣言を `redeemCibaRequest(c, params, tokenClient, authenticatedClientId, binding)` から `redeemCibaRequest(deps, params, tokenClient, authenticatedClientId, binding)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / 処理 `const accessTokenStore = deps.accessTokenStore`: 式を書き換えた / 処理 `const cibaStore = deps.cibaAuthenticationRequestS…`: 式を書き換えた / 処理 `const cibaConfig = deps.config`: 式を書き換えた / 処理 `const cibaSigningKey = deps.signingKeys[0]`: `c` を `deps` に変えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（CIBA のストアと、トークンの発行と保存に使う依存）だけを受け取る。
応答をフレームワークのレスポンスで返さず、`respondToken()` の記述（`EndpointResponse`）で返す。`auth_req_id` を引き換える条件と応答の中身は変えない。

## issueClientCredentialsToken <!-- hono:oidc-provider/features/client-credentials/steps/dispatch-client-credentials.ts#issueClientCredentialsToken -->

<!-- 自動要約: 宣言を `issueClientCredentialsToken(c, params, tokenClient, binding)` から `issueClientCredentialsToken(deps, params, tokenClient, binding)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / 処理 `const accessTokenStore = deps.accessTokenStore`: 式を書き換えた / 処理 `const signingKey = deps.signingKeys[0]`: `c` を `deps` に変えた / 処理 `const signingKey = deps.signingKeys[0]`: `get('signingKeys')` を `signingKeys` に変えた / `return respondToken({ status, body })`: 引数 `c` を消した -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、`accessTokenStore`、`signingKeys`）だけを受け取る。
応答をフレームワークのレスポンスで返さず、`respondToken()` の記述（`EndpointResponse`）で返す。発行するトークンと応答の中身は変えない。

## redeemDeviceCode <!-- hono:oidc-provider/features/device-authorization-grant/steps/dispatch-device-code.ts#redeemDeviceCode -->

<!-- 自動要約: 宣言を `redeemDeviceCode(c, params, tokenClient, authenticatedClientId, binding)` から `redeemDeviceCode(deps, params, tokenClient, authenticatedClientId, binding)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / 処理 `const accessTokenStore = deps.accessTokenStore`: 式を書き換えた / 処理 `const deviceStore = deps.deviceAuthorizationStore`: 式を書き換えた / 処理 `const deviceConfig = deps.config`: 式を書き換えた / 処理 `const deviceSigningKey = deps.signingKeys[0]`: `c` を `deps` に変えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（デバイス認可のストアと、トークンの発行と保存に使う依存）だけを受け取る。
応答をフレームワークのレスポンスで返さず、`respondToken()` の記述（`EndpointResponse`）で返す。`device_code` を引き換える条件と応答の中身は変えない。

## dpopProofOf <!-- hono:oidc-provider/features/dpop/request.ts#dpopProofOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:token -->
DPoP の機能のステップが読む値（リクエストのメソッドと `DPoP` ヘッダーの値）を、Web 標準の `Request` から取り出すマッパーを足す。
ヘッダーが二つあるときは、`Headers` がカンマでつないだ一つの値をそのまま渡し、一つの proof でないとして拒否するのはステップに任せる。

## boundGrantRecordOf <!-- hono:oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#boundGrantRecordOf -->

<!-- 自動要約: 宣言を `boundGrantRecordOf(c, params)` から `boundGrantRecordOf(deps, params)` に変えた / `return (await deps.authCodeStore.get(params.code)…`: `c` を `deps` に変えた / `return (await deps.authCodeStore.get(params.code)…`: `get('authCodeStore')` を `authCodeStore` に変えた / `deps.authCodeStore.get()` の呼び出し: `c` を `deps` に変えた / `deps.authCodeStore.get()` の呼び出し: `get('authCodeStore')` を `authCodeStore` に変えた / `return (await deps.refreshTokenStore.get(params.r…`: `c` を `deps` に変えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`authCodeStore`、`refreshTokenStore`）だけを受け取る。
認可コードかリフレッシュトークンのレコードを読む条件は変えない。

## validateDpopGrantBinding <!-- hono:oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#validateDpopGrantBinding -->

<!-- 自動要約: 宣言を `validateDpopGrantBinding(c, params, authenticatedClientId, dpopJkt)` から `validateDpopGrantBinding(deps, params, authenticatedClientId, dpopJkt)` に変えた / `boundGrantRecordOf()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`authCodeStore`、`refreshTokenStore`）だけを受け取り、`boundGrantRecordOf()` に渡す。
束縛した鍵を確かめる内容と、確かめずに後のステップに任せる場合は変えない。

## redeemIdJag <!-- hono:oidc-provider/features/id-jag/steps/dispatch-id-jag-redemption.ts#redeemIdJag -->

<!-- 自動要約: 宣言を `redeemIdJag(c, params, tokenClient, binding)` から `redeemIdJag(deps, params, tokenClient, binding)` に変えた / 処理 `const accessTokenStore = deps.accessTokenStore`: 式を書き換えた / 処理 `const idJagRedemptionConfig = deps.config`: 式を書き換えた / 処理 `const idJagAccessTokenSigningKey = deps.signingKe…`: `c` を `deps` に変えた / 処理 `const idJagAccessTokenSigningKey = deps.signingKe…`: `get('signingKeys')` を `signingKeys` に変えた / `return respondToken({ status, body })`: 引数 `c` を消した -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、`accessTokenStore`、`signingKeys`）だけを受け取る。
応答をフレームワークのレスポンスで返さず、`respondToken()` の記述（`EndpointResponse`）で返す。ID-JAG を引き換える条件と応答の中身は変えない。

## decideRefreshTokenIssuance <!-- hono:oidc-provider/features/refresh-token/steps/decide-refresh-token-issuance.ts#decideRefreshTokenIssuance -->

<!-- 自動要約: 宣言を `decideRefreshTokenIssuance(c, tokenClient, validatedRequest)` から `decideRefreshTokenIssuance(deps, tokenClient, validatedRequest)` に変えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`）だけを受け取る。
リフレッシュトークンを発行するかの判断は変えない。

## issueRefreshToken <!-- hono:oidc-provider/features/refresh-token/steps/issue-refresh-token.ts#issueRefreshToken -->

<!-- 自動要約: 宣言を `issueRefreshToken(c, input)` から `issueRefreshToken(deps, input)` に変えた / 処理 `const refreshTokenStore = deps.refreshTokenStore`: 式を書き換えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、`refreshTokenStore`）だけを受け取る。
発行して保存するリフレッシュトークンの中身は変えない。

## revokeRotatedRefreshToken <!-- hono:oidc-provider/features/refresh-token/steps/revoke-rotated-refresh-token.ts#revokeRotatedRefreshToken -->

<!-- 自動要約: 宣言を `revokeRotatedRefreshToken(c, params, validatedRequest)` から `revokeRotatedRefreshToken(deps, params, validatedRequest)` に変えた / 条件 `!deps.config.refreshTokenRotationEnabled`: 式を書き換えた / 処理 `const refreshTokenResolver = deps.refreshTokenRes…`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、`refreshTokenResolver`）だけを受け取る。
ローテーションが有効なときに古いリフレッシュトークンを失効させる振る舞いは変えない。

## validateRefreshTokenGrant <!-- hono:oidc-provider/features/refresh-token/steps/validate-refresh-token-grant.ts#validateRefreshTokenGrant -->

<!-- 自動要約: 宣言を `validateRefreshTokenGrant(c, params, authenticatedClientId, grantType)` から `validateRefreshTokenGrant(deps, params, authenticatedClientId, grantType)` に変えた / 処理 `const refreshTokenResolver = deps.refreshTokenRes…`: 式を書き換えた / 処理 `const authenticationSessionResolver = deps.authen…`: 式を書き換えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`refreshTokenResolver`、`authenticationSessionResolver`）だけを受け取る。
リフレッシュトークンを確かめる内容と順序は変えない。

## exchangeToken <!-- hono:oidc-provider/features/token-exchange/steps/dispatch-token-exchange.ts#exchangeToken -->

<!-- 自動要約: 宣言を `exchangeToken(c, params, tokenClient, binding)` から `exchangeToken(deps, params, tokenClient, binding)` に変えた / 処理 `const accessTokenResolver = deps.accessTokenResol…`: 式を書き換えた / 処理 `const accessTokenStore = deps.accessTokenStore`: 式を書き換えた / 処理 `const exchangeConfig = deps.config`: 式を書き換えた / 処理 `const exchangeSigningKey = deps.signingKeys[0]`: `c` を `deps` に変えた / 処理 `const exchangeSigningKey = deps.signingKeys[0]`: `get('signingKeys')` を `signingKeys` に変えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、`accessTokenResolver`、`accessTokenStore`、`signingKeys`）だけを受け取る。
応答をフレームワークのレスポンスで返さず、`respondToken()` の記述（`EndpointResponse`）で返す。トークン交換の条件と応答の中身は変えない。

## authenticateTokenClient <!-- hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient -->

<!-- 自動要約: 宣言を `authenticateTokenClient(c, params, authorization)` から `authenticateTokenClient(deps, params, authorization)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（クライアントの認証の依存と `tokenClientResolver`）だけを受け取り、共有の `verifyPresentedClientCredential()` にそのまま渡す。
クライアントを認証する内容と順序は変えない。

## requireTokenDpopNonce <!-- hono:oidc-provider/features/dpop/steps/require-dpop-nonce.ts#requireTokenDpopNonce -->

<!-- 自動要約: 宣言を `requireTokenDpopNonce(c)` から `requireTokenDpopNonce(deps, input, responseHeaders)` に変えた / `authorizationServerNonceOf()` の呼び出し: 引数の 式を書き換えた / `return undefined`: `undefined` を足した / `return await requireDpopNonce(deps, input.proof, …` を足した / `await requireDpopNonce()` の呼び出し を消した / 処理 `終わり` を消した -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、依存と、マッパー（`dpopProofOf()`）が取り出した `DPoP` ヘッダーの値を受け取る。
次の nonce は、ハンドラーが持つ `responseHeaders` の `DPoP-Nonce` に入れるので、拒否するときのレスポンスにも付く。
nonce を受け付けた時刻は、リクエストコンテキストに入れず戻り値で返し、パイプラインが `verifyDpopTokenRequest()` に渡す。
`dpopNonceRequiredAtAuthorizationServer` が無いときに何もしない振る舞いと、nonce を求める条件は変えない。

## verifyDpopTokenRequest <!-- hono:oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest -->

<!-- 自動要約: 宣言を `verifyDpopTokenRequest(c, tokenClient)` から `verifyDpopTokenRequest(deps, input, tokenClient, dpopNonceCheckedAt)` に変えた / `readDpopProofHeader()` の呼び出し: 引数の 式を書き換えた / `verifyDpopRequestProof()` の呼び出し: 引数 `deps` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: input.method, path: '/token',…` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `c` を消した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: c.req.method, path: '/token',…` を消した -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、依存と、マッパー（`dpopProofOf()`）が取り出したメソッドと `DPoP` ヘッダーの値と、前のブロックが返した `dpopNonceCheckedAt` を受け取る。
認証の前に受け付けた nonce をその時刻で確かめるので、クライアントの認証の間に古くなったとして拒否しない振る舞いは変えない。
proof を確かめる内容と、トークンを束縛する鍵を決める規則も変えない。

## issueIdJag <!-- hono:oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#issueIdJag -->

<!-- 自動要約: 宣言を `issueIdJag(c, params, tokenClient)` から `issueIdJag(deps, params, tokenClient)` に変えた / 処理 `const idJagIssuanceConfig = deps.config`: 式を書き換えた / 処理 `const idJagSigningKeys = deps.signingKeys`: 式を書き換えた / `idTokenHintJwks()` の呼び出し: 引数の `c` を `deps` に変えた / `processIdJagIssuanceRequest()` の呼び出し: 引数の 式を書き換えた / `return respondToken({ status, body })`: 引数 `c` を消した -->
<!-- 届く先: hono:token -->
リクエストコンテキストではなく、使う依存（`config`、署名鍵、`id_token` を確かめる鍵を読む依存）だけを受け取る。
応答をフレームワークのレスポンスで返さず、`respondToken()` の記述（`EndpointResponse`）で返す。
`idTokenHintJwks()` が鍵の集合を必ず返すようになったので、鍵が無いときに投げる分岐は要らない。ID-JAG を発行する条件と応答の中身は変えない。

## resolveCibaUser <!-- nextjs:app/_oidc-provider/features/ciba/user.ts#resolveCibaUser -->

<!-- 自動要約: 宣言を `resolveCibaUser(loginHint)` から `resolveCibaUser(deps, loginHint)` に変えた / `stores.userStore.getClaims()` を `deps.userStore.getClaims()` に置き換えた / JSDoc を変えた -->
<!-- 届く先: なし -->
`ciba` の context フックが、この関数を `cibaUserResolver` として依存に入れる（Hono の `cibaUserResolver` と同じ値）。機能の一覧は `provider.ts` に読み込まれるので、このファイルが `provider.ts` を import すると循環する。そこで `stores` を import せず、ユーザーストアを依存（`deps.userStore`）で受け取る。ヒントをユーザー名として読む既定の振る舞いは変えない。

## applyContextOf <!-- nextjs:app/_oidc-provider/features/feature.ts#applyContextOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Next.js の `provider.ts` が、Hono と同じ型の依存（`ProviderDependencies`）を組み立てるための関数。機能の context フックを、Hono と同じく組み立て中の依存を受け取り、機能の依存を返す形にした。Next.js では `provider.ts` を読み込んだときに一度だけ呼び、署名鍵はリクエストごとに `dependencies()` が足す。`dynamic-client-registration` は `clientResolver` と `tokenClientResolver` を広げる。`ciba`、`device-authorization-grant`、`dpop` は自分の依存を入れる。

## toResponse <!-- nextjs:app/_oidc-provider/http.ts#toResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
共有のステップが返す応答の記述（`EndpointResponse`）を、Next.js の Route Handler のレスポンスにする縁の関数。Hono の `sendResponse()` と同じく、記述のヘッダーの後に `responseHeaders`（`DPoP-Nonce` など）を重ねる。移したエンドポイントから使う。

## dependencies <!-- nextjs:app/_oidc-provider/provider.ts#dependencies -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Next.js の Route Handler とページが、Hono と同じ型の依存を受け取って共有のステップへ渡すための関数。署名鍵の読み込み（今の `[load-signing-keys]` のブロック）を依存の組み立てに移した。読み込めなければ `undefined` を返すので、Route Handler は 503（`signingKeysUnavailable()`）で、ページはエラー画面で止める。どの Route Handler とページも、この関数で依存を受け取る。

## validateRegistrationMetadata <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#validateRegistrationMetadata -->

<!-- 自動要約: 宣言を `validateRegistrationMetadata(c, metadata)` から `validateRegistrationMetadata(deps, metadata)` に変えた / 処理 `const config = deps.dynamicClientRegistrationConf…`: 式を書き換えた / 処理 `const providerConfig = deps.config`: 式を書き換えた / `supportedResponseTypes()` の呼び出し を `supportedResponseTypesOf()` の呼び出し に置き換えた / `validateClientMetadata()` の呼び出し: 引数の 式を書き換えた / `signingAlgsOf()` の呼び出し: 引数の 式を書き換えた（2 箇所） -->
<!-- 届く先: hono:register -->
登録で受け付ける `response_types` を、`supportedResponseTypes()` の代わりに `supportedResponseTypesOf(features)` から得る。置き換えた理由は `validateAuthorizationRequestParams` と同じで、受け付ける値は変わらない。
リクエストコンテキストではなく、使う依存（`dynamicClientRegistrationConfig`、`config`、ID トークンと UserInfo の署名鍵）だけを受け取る。どれも今まで `c.get()` で読んでいたものと同じ値である。検証する内容と順序は変えない。

## supportedResponseTypesOf <!-- hono:oidc-provider/features/feature.ts#supportedResponseTypesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:discovery, hono:authorize, hono:register -->
OP が応答する `response_type` の一覧（`code` と、機能が応答するレスポンスタイプ）を返す関数を、`endpoints/authorize/response-type.ts` の `supportedResponseTypes()` から機能の登録簿へ移した。Next.js の登録簿にも同じ名前と結果の関数を置き、ディスカバリーの `build-metadata` のステップを両方のツリーで同じ内容にするためである。同じ値は一度だけ含める（今の機能に重なる値はない）。

## registerClient <!-- nextjs:app/(dynamic-client-registration)/register/route.ts#registerClient -->

<!-- 自動要約: 宣言を `registerClient(request)` から `registerClient(deps, request)` に変えた / ステップ「登録してよいリクエストか確かめる」 を足した / ステップ「ボディを読む前にヘッダーを確かめる」 を足した / `loadSigningKeys()` の呼び出し を `parseRegistrationRequest()` の呼び出し に置き換えた / `registrationBodyOf()` の呼び出し を足した / 条件 `!isJson(request.headers.get('Content-Type') ?? '')` を消した -->
<!-- 届く先: nextjs:register -->
クライアント登録エンドポイントのブロックを、Hono のパイプラインと同じ並びとマーカーで、共有のステップを呼ぶ形にした。依存とリクエストを受け取り、応答の記述を返す。リクエストの値は、各ブロックが自分のステップの読む分だけをマッパー（`initialAccessTokenOf()`、`registrationHeadersOf()`、`registrationBodyOf()`）で取り出すので、ヘッダーで拒否するリクエストのボディは今までどおり読まない。
今まで `try` の外にあった `[verify-initial-access-token]` のブロックも `try` の中に入り、401 はステップが投げて `[respond-error]` のブロックが返す。ステータス、`WWW-Authenticate`、キャッシュのヘッダーは変わらない。設定の `verifyInitialAccessToken` が投げたときは、Next.js の既定の 500 ではなく、ほかのステップが投げたときと同じ応答（登録のエラーなら 400、それ以外はキャッシュさせない 500 の `server_error`）になる。
署名鍵は `[parse-request]` のブロックで読み込まず、`POST` が `dependencies()` で依存とともに読み込む。ID トークンと UserInfo の鍵は、今までの `loadSigningKeys()` と同じ集合である。設定とストアは、dynamic-client-registration の機能の `context` のフックが依存に入れた、今までと同じオブジェクトを読む。
ブロックの中で鍵を読み込まなくなったので、署名鍵の検証（`validateSigningKeySet()` から呼ぶ core の関数）は根から届かなくなり、根から届く core の関数は Hono の登録エンドポイントと同じになる。

## publishJwks <!-- nextjs:app/.well-known/jwks.json/route.ts#publishJwks -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:jwks -->
JWKS の Route Handler のブロックを、Hono と同じ marker と並び（`collect-public-keys`、`export-jwks`、`respond`）で共有のステップを呼ぶ形にした関数。依存を受け取り、応答の記述を返す。Hono の `publishJwks()` と同じく、鍵を JWK に書き出せないときは 500 の `server_error` の JSON で応答する。今までは処理されない例外で、Next.js が 500 にしていた。marker を持つこの関数がエンドポイントの根になり、GET（CORS）と、GET が呼ぶ `dependencies()` の署名鍵の検証は根から届かなくなる。根から届く core の関数は Hono の JWKS と同じになる。

## discovery <!-- nextjs:app/.well-known/openid-configuration/route.ts#discovery -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:discovery -->
ディスカバリーの Route Handler のブロックを、Hono と同じ marker と並び（`collect-signing-algorithms`、`build-metadata`、`respond`）で共有のステップを呼ぶ形にした関数。依存を受け取り、応答の記述を返す。`[load-signing-keys]` のブロックは、依存の組み立て（`provider.ts` の `dependencies()`）に移った。メタデータの中身と並びは変わらない。署名鍵の検証（`validateSigningKeySet()` から呼ぶ core の `assertKeyStrength()` など）は、GET が呼ぶ `dependencies()` の中で行うので、このエンドポイントの根からは届かなくなる。鍵をアプリのミドルウェアで読む Hono と同じで、根から届く core の関数は Hono のディスカバリーと同じになる。

## buildDiscoveryMetadata <!-- nextjs:app/_oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:discovery -->
Hono の `endpoints/discovery/steps/build-metadata.ts` と同じ内容の共有のステップ（import の拡張子だけが違う）。今までの Route Handler の `[build-metadata]` と `[respond]` のブロックが組み立てていたメタデータと同じものを返す。

## collectAdvertisedSigningKeys <!-- nextjs:app/_oidc-provider/endpoints/discovery/steps/collect-signing-algorithms.ts#collectAdvertisedSigningKeys -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:discovery -->
Hono と同じ内容の共有のステップ。今までのブロックが署名鍵から求めていた、ID トークンの署名鍵と UserInfo の署名アルゴリズムを、依存の鍵の集合から求める。

## respondDiscovery <!-- nextjs:app/_oidc-provider/endpoints/discovery/steps/respond.ts#respondDiscovery -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:discovery -->
Hono と同じ内容の共有のステップ。今までと同じく、`Cache-Control: public, max-age=3600` を付けた 200 の応答の記述を返す。

## collectPublishedKeys <!-- nextjs:app/_oidc-provider/endpoints/jwks/steps/collect-public-keys.ts#collectPublishedKeys -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:jwks -->
Hono と同じ内容の共有のステップ。汎用、ID トークン用、UserInfo 用の鍵の集合を、今までと同じ順につなぐ。

## buildJwksDocument <!-- nextjs:app/_oidc-provider/endpoints/jwks/steps/export-jwks.ts#buildJwksDocument -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:jwks -->
Hono と同じ内容の共有のステップ。今までの `publishedKeys()` と書き出しを合わせたもので、同じ `kid` の鍵を一度だけ含めて JWK Set にする。鍵が一つもないときは投げるが、Next.js では `dependencies()` が空の集合を先に拒むので、ここには届かない。

## respondJwks <!-- nextjs:app/_oidc-provider/endpoints/jwks/steps/respond.ts#respondJwks -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:jwks -->
Hono と同じ内容の共有のステップ。今までと同じく、`Cache-Control: public, max-age=3600` を付けた 200 の応答の記述を返す。

## supportedResponseTypesOf <!-- nextjs:app/_oidc-provider/features/feature.ts#supportedResponseTypesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:discovery, nextjs:authorize, nextjs:register -->
Hono の登録簿と同じ名前と結果の関数。共有のステップ（`build-metadata`）が両方のツリーで同じ import になるように足した。Next.js の認可リクエストの検証と動的クライアント登録も、自分で並べていた `['code', ...responseTypesOf(features)]` の代わりにこれを使う。

## GET <!-- nextjs:app/.well-known/jwks.json/route.ts#GET -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, publicCors, …)`: 引数の 式を書き換えた / `jwks()` の呼び出し を `publishJwks()` の呼び出し に置き換えた / `toResponse()` の呼び出し を足した / `withCors()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、署名鍵を読み込めなければ、今までと同じ 503（`signingKeysUnavailable()`）で応答する。読み込めれば `publishJwks()` の応答の記述を `toResponse()` でレスポンスにする。どちらにも今までどおり `publicCors` のヘッダーを付ける。

## GET <!-- nextjs:app/.well-known/openid-configuration/route.ts#GET -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, publicCors, …)`: 引数の `await providerMetadata` を `toResponse` に変えた / `return withCors(request, publicCors, …)`: 引数の `discovery(deps)` を足した / `providerMetadata()` の呼び出し を `discovery()` の呼び出し に置き換えた / `toResponse()` の呼び出し を足した -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、署名鍵を読み込めなければ、今までと同じ 503（`signingKeysUnavailable()`）で応答する。読み込めれば `discovery()` の応答の記述を `toResponse()` でレスポンスにする。どちらにも今までどおり `publicCors` のヘッダーを付ける。

## contribute <!-- nextjs:app/_oidc-provider/endpoints/step.ts#contribute -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
共有のファイル `endpoints/step.ts` の一部。Hono などの graph が読む説明の関数で、Next.js では使わないが、ファイルを両方のツリーで同じ内容にするために置く。

## defineEndpoint <!-- nextjs:app/_oidc-provider/endpoints/step.ts#defineEndpoint -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
共有のファイル `endpoints/step.ts` の一部。Hono などの `endpoint.ts` が使う関数で、Next.js では使わないが、ファイルを両方のツリーで同じ内容にするために置く。Next.js の Route Handler の説明（`endpoint.ts`）は、今までどおり `_oidc-provider/endpoint.ts` の `defineEndpoint()` で書く。

## step <!-- nextjs:app/_oidc-provider/endpoints/step.ts#step -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono の `endpoints/step.ts` と同じ内容の共有のファイル。共有のステップが `step()` で説明（`meta`）を書くので、Next.js にも置いた。

## verifyPresentedClientCredential <!-- nextjs:app/_oidc-provider/client-auth.ts#verifyPresentedClientCredential -->

<!-- 自動要約: 宣言を `verifyPresentedClientCredential(client, presented, endpointPath)` から `verifyPresentedClientCredential(deps, client, presented, endpointPath)` に変えた / `await verifyPrivateKeyJwtAssertion()` の呼び出し: 引数 `deps` を足した -->
<!-- 届く先: nextjs:token, nextjs:introspection, nextjs:revocation, nextjs:par, nextjs:device-authorization, nextjs:backchannel-authentication -->
Hono の `client-auth.ts` と同じ内容の共有のファイルにした（import の拡張子だけが違う）。設定とストアを `provider.ts` から読む代わりに、依存（`ClientAuthDependencies`）で受け取る。トークンエンドポイントの共有の `authenticate-client` のステップが、両方のツリーで同じ関数を呼べるようにするためである。確かめる内容は変わらない。

## verifyPrivateKeyJwtAssertion <!-- nextjs:app/_oidc-provider/client-auth.ts#verifyPrivateKeyJwtAssertion -->

<!-- 自動要約: 宣言を `verifyPrivateKeyJwtAssertion(client, clientAssertion, endpointPath)` から `verifyPrivateKeyJwtAssertion(deps, client, clientAssertion, endpointPath)` に変えた / 処理 `const config = deps.config` を足した / 処理 `const jtiStore = deps.clientAssertionJtiStore` を足した / `loadClientAssertionKeys()` の呼び出し: 引数の `deps` を足した / `getClientKeyResolver()` の呼び出し を `getClientKeyResolver()` の呼び出し に置き換えた / `await consumeClientAssertionJti()` の呼び出し: 引数の `stores.clientAssertionJtiStore` を `jtiStore` に変えた -->
<!-- 届く先: nextjs:token, nextjs:introspection, nextjs:revocation, nextjs:par, nextjs:device-authorization, nextjs:backchannel-authentication -->
`verifyPresentedClientCredential` と同じく、共有のファイルの関数にした。設定（受け付ける alg、`aud`）と `jti` のストアを依存から読み、`jwks_uri` の鍵も読むリゾルバを `client-jwks-uri.ts` の `getClientKeyResolver(deps)` から得る。アサーションの検証と `jti` の再利用の拒否は変わらない。

## getClientKeyResolver <!-- nextjs:app/_oidc-provider/client-jwks-uri.ts#getClientKeyResolver -->

<!-- 自動要約: app/_oidc-provider/provider.ts から移した / 宣言を `getClientKeyResolver()` から `getClientKeyResolver(deps)` に変えた / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `deps` を足した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `deps.clientKeyResolver` を足した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `{ fetch: deps.outboundFetch }` を足した / `return withRegisteredClientJwksUri(deps, deps.cli…`: 引数 `config` を消した -->
<!-- 届く先: nextjs:authorize, nextjs:token, nextjs:introspection, nextjs:revocation, nextjs:par, nextjs:device-authorization, nextjs:backchannel-authentication -->
`provider.ts` から Hono と同じ `client-jwks-uri.ts` へ移し、依存を受け取る形にした。依存の `clientKeyResolver` と `clientResolver`（機能の context フックが広げたもの）と `outboundFetch` を使うのは、今までの `provider.ts` の関数と同じである。

<!-- 関連するテスト（199）: should describe an active access token that is not bound to a key as a Bearer token / should describe the key and the token_type of an access token bound to a key / should sign the key and the token_type of an access token bound to a key into the JWT response / should describe a refresh token bound to a key without its key / should answer { active: false } for a token the provider never issued / should answer 201 with a request_uri and its lifetime that may not be cached / should store the pushed parameters with the client_id of the authenticated client under the request_uri / should store the parameters without the client_secret of a client that sent it in the body / should store the parameters of a public client that sent only its client_id / should store the parameters without the client assertion of a private_key_jwt client ほか 189。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 返すリゾルバの振る舞いは変わらず、`client-jwks-uri.test.ts`（Hono と同じ内容に合わせた）と、`jwks_uri` を登録したクライアントを使う各ルートのテストがそのまま確かめる。

## withRegisteredClientJwksUri <!-- nextjs:app/_oidc-provider/client-jwks-uri.ts#withRegisteredClientJwksUri -->

<!-- 自動要約: 宣言を `withRegisteredClientJwksUri(config, clientResolver, base, options)` から `withRegisteredClientJwksUri(deps, base, options)` に変えた / 処理 `const config = deps.config` を足した / `clientJwksUriLoadOptionsOf()` の呼び出し を足した / `ClientJwksUriKeyOptions.findJwksUri`、`ClientJwksUriKeyOptions.load` の実装: 式を書き換えた / `ClientJwksUriKeyOptions.findJwksUri`、`ClientJwksUriKeyOptions.load` の実装 を足した / 処理 `const jwksUriOptions = { findJwksUri, load }` を消した -->
<!-- 届く先: nextjs:authorize, nextjs:token, nextjs:introspection, nextjs:revocation, nextjs:par, nextjs:device-authorization, nextjs:backchannel-authentication -->
Hono と同じ内容の共有のファイルにし、設定とクライアントのリゾルバを依存で受け取る。今までは作ったリゾルバが鍵を求められるたびに設定の用途を読み直していたが、Hono と同じく作ったときに読む。どのエンドポイントも使うたびに `getClientKeyResolver(deps)` で作り直すので、その時点の設定が効くことは変わらない。`jwks_uri` の鍵のキャッシュは、`shared()` の代わりに Hono と同じ `globalThis.__oidcClientJwksUriCache` に置く。どのモジュールの層からも同じキャッシュを使う。

## verifyDpopRequestProof <!-- nextjs:app/_oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof -->

<!-- 自動要約: 宣言を `verifyDpopRequestProof(proof, target)` から `verifyDpopRequestProof(deps, proof, target)` に変えた / 処理 `const config = deps.config` を足した / `await validateDpopProofNonce()` の呼び出し: 引数の `process.env` を `deps` に変えた / `await validateDpopProofNonce()` の呼び出し: 引数の `OIDC_DPOP_NONCE_SECRET` を `dpopNonceSecret` に変えた / `dpopNonceKeyOf()` の呼び出し: 引数の `process.env` を `deps` に変えた / `dpopNonceKeyOf()` の呼び出し: 引数の `OIDC_DPOP_NONCE_SECRET` を `dpopNonceSecret` に変えた -->
<!-- 届く先: nextjs:token, nextjs:userinfo, nextjs:par -->
Hono の `features/dpop/proof.ts` と同じ内容の共有のファイルにした（import の拡張子だけが違う）。設定、DPoP の nonce の秘密、`jti` を覚えるストアを、`provider.ts` のモジュール変数と環境変数 `OIDC_DPOP_NONCE_SECRET` から読む代わりに、依存（`DpopProofDependencies`）で受け取る。トークンエンドポイントの共有の DPoP のステップが、両方のツリーで同じ関数を呼べるようにするためである。確かめる内容と順序は変わらない。秘密は、リクエストごとではなく、`provider.ts` が依存を組み立てるときに一度だけ環境変数から読む（dpop の機能の context フック）。

## authorizationServerNonceOf <!-- nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#authorizationServerNonceOf -->

<!-- 自動要約: 宣言を `authorizationServerNonceOf(settings)` から `authorizationServerNonceOf(config)` に変えた / `return config.dpopNonceRequiredAtAuthorizationSer…`: `settings` を `config` に変えた -->
<!-- 届く先: nextjs:token, nextjs:par -->
引数の名前を、Hono の共有の関数と同じ `config` にした。振る舞いは変わらない。

## requireDpopNonce <!-- nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#requireDpopNonce -->

<!-- 自動要約: 宣言を `requireDpopNonce(request, server)` から `requireDpopNonce(deps, dpopHeader, server, responseHeaders)` に変えた / `readDpopProofHeader()` の呼び出し: 引数の 式を書き換えた / `return undefined`: `undefined` を足した / 処理 `const config = deps.config` を足した / `dpopNonceKeyOf()` の呼び出し: 引数の `process.env` を `deps` に変えた / `dpopNonceKeyOf()` の呼び出し: 引数の `OIDC_DPOP_NONCE_SECRET` を `dpopNonceSecret` に変えた -->
<!-- 届く先: nextjs:token, nextjs:par -->
Hono と同じ形にした。依存、`DPoP` ヘッダーの値、nonce のサーバー、レスポンスヘッダーを受け取り、次の nonce をレスポンスヘッダーの `DPoP-Nonce` に入れて、nonce を受け付けた時刻を返す。受け付けた時刻はリクエストに結びつけて覚えず、戻り値で返す。トークンと PAR のブロックは、それを後のブロックに引数で渡す。nonce を作る順序、拒否する前に次の nonce を入れること、秘密が短いときに nonce を入れずに投げることは変わらない。

## resourceServerNonceOf <!-- nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#resourceServerNonceOf -->

<!-- 自動要約: 宣言を `resourceServerNonceOf(settings)` から `resourceServerNonceOf(config)` に変えた / `return config.dpopNonceRequiredAtResourceServer ?…`: `settings` を `config` に変えた -->
<!-- 届く先: nextjs:userinfo -->
`authorizationServerNonceOf` と同じく、引数の名前を Hono と同じ `config` にした。振る舞いは変わらない。

## endSession <!-- nextjs:app/(rp-initiated-logout)/logout/route.ts#endSession -->

<!-- 自動要約: 関数を消した -->
<!-- 届く先: nextjs:logout -->
`GET` と `POST` の `/logout` に代わって `id_token_hint` を検証し、ログアウトするか確認画面を出すかを決めていた関数を消した。同じ判定は、Hono などと同じステップ `processEndSessionRequest()`（`_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/`）がし、応答の代わりに結果を返す。応答は `screens.ts` の `respondToLogout()` が作る。`id_token_hint` を検証する鍵の集合は、ステップが依存を渡した `idTokenHintJwks()` から得るので、今までと変わらない。署名鍵を読み込めないときは、`GET` と `POST` がステップを呼ぶ前に 503 の `server_error` で応答する（今までは、ヒントを検証するときに読めなければ例外を投げていた）。

<!-- 関連するテスト（2）: should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 署名鍵を読めるときの応答は変わらないので、E2E のログアウトのテストはそのまま確かめる。署名鍵を読めないときの 503（`id_token_hint` の無い `GET /logout` を含む）と、移す前と同じ応答は、新しい Route Handler のテスト（`logout/route.test.ts`、`logout/approve/route.test.ts`）が確かめる。

## idTokenHintJwks <!-- nextjs:app/_oidc-provider/id-token-hint-jwks.ts#idTokenHintJwks -->

<!-- 自動要約: app/_oidc-provider/provider.ts から移した / 宣言を `idTokenHintJwks(keys)` から `idTokenHintJwks(deps)` に変えた / 条件 `deps.jwksProvider !== undefined` を足した（早期リターン） / `return signingKeysToJwkSet(deps.idTokenSigningKey…`: 引数の `keys` を `deps` に変えた / `return signingKeysToJwkSet(deps.idTokenSigningKey…`: 引数の `idToken` を `idTokenSigningKeys` に変えた / `signingKeysToJwkSet()` の呼び出し: 引数の `keys` を `deps` に変えた -->
<!-- 届く先: nextjs:authorize, nextjs:logout -->
`provider.ts` から、Hono と同じ内容の共有のファイル `id-token-hint-jwks.ts` へ移した（import の拡張子だけが違う）。署名鍵の集合の代わりに依存を受け取り、依存に `jwksProvider` があればその JWK Set を、無ければ ID トークンの署名鍵の公開鍵を返す。トークンエンドポイントの共有の ID-JAG のステップが、両方のツリーで同じ関数を呼べるようにするためである。Next.js の依存は `jwksProvider` を組み立てないので、返す JWK Set は今までと同じである。

<!-- 関連するテスト（38）: should let the authorization endpoint use the request_uri once / should redirect invalid_request with the state for a dpop_jkt that is not a thumbprint, and store no transaction / should keep the confirmation in the transaction the login and consent screens continue / should store the transaction of a request without dpop_jkt, or with an empty one, without cnf / should bind the transaction to the dpop_jkt of the signed Request Object, not to the one of the query / should bind the transaction to the dpop_jkt pushed to the PAR endpoint / should bind the code issued for SSO with prior consent to dpop_jkt / should bind the code the consent screen issues from the transaction of the request / should exchange the code only with a proof of the key of dpop_jkt (RFC 9449 Figure 5) / should bind the code issued for the request_uri to the key of the DPoP proof of the pushed request ほか 28。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 返す JWK Set は変わらないので、`id_token_hint` を送る認可とログアウトのテストと、ID-JAG の発行のテストがそのまま確かめる。Hono にもこの関数だけのテストはなく、使うエンドポイントのテストで確かめている。

## tokenRequestOf <!-- nextjs:app/_oidc-provider/endpoints/token/request.ts#tokenRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono の `endpoints/token/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`POST` が受け取った `Request` から、ステップが読む `Content-Type`、`Authorization` とボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。今までのブロックはボディを読めないと `token()` の外まで投げ、Next.js の既定の 500 になっていた。これからは `parseTokenRequest()` が、Hono と同じキャッシュさせない 500 の `server_error`（JSON）にする。

## authenticateTokenClient <!-- nextjs:app/_oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono の `endpoints/token/steps/authenticate-client.ts` と同じ内容の共有のステップ（import の拡張子だけが違う）。今までの `[authenticate-client]` のブロックと同じ core の関数を同じ順に呼び、クライアントを依存の `tokenClientResolver` で引く。ブロックが使っていた `provider.ts` の `clientResolver` も、同じ `registeredClients` に機能のフックを同じく掛けたものなので、見つかるクライアントは変わらない。

## buildTokenResponse <!-- nextjs:app/_oidc-provider/endpoints/token/steps/build-token-response.ts#buildTokenResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[build-token-response]` のブロックと同じボディを、依存の `config` から組み立てる。

## issueAccessToken <!-- nextjs:app/_oidc-provider/endpoints/token/steps/issue-access-token.ts#issueAccessToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[issue-access-token]` のブロックと同じペイロードと `aud` で、アクセストークンを発行する。発行の方式は、`provider.ts` の `accessTokenIssuer` ではなく、依存の `config.accessTokenFormat` からリクエストごとに選ぶ。`accessTokenIssuer` も同じ設定から選んでいたので、発行するトークンは変わらない。生成した後で `accessTokenIssuer` を差し替えていた利用者への移し方は、changeset に書いた。

## issueIdToken <!-- nextjs:app/_oidc-provider/endpoints/token/steps/issue-id-token.ts#issueIdToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[issue-id-token]` のブロックと同じ条件とクレームで、ID トークンを発行する。ID トークンに独自のクレームを加える場所も、ブロックからこのステップに移る。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/endpoints/token/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `isFormUrlEncoded(request)` と同じ比べ方を、マッパーが取り出した `Content-Type` の値に対してする。`http.ts` の関数は、認可エンドポイントを共有のステップに移したときに、使う Route Handler が無くなったので消した。

## isTokenRequestParams <!-- nextjs:app/_oidc-provider/endpoints/token/steps/parse-request.ts#isTokenRequestParams -->

<!-- 自動要約: app/token/route.ts から移した / 宣言（引数か戻り値の型）を変えた / 処理 `const p = params as Record<string, unknown>` を足した / `return typeof p['grant_type'] === 'string'`: 式を書き換えた -->
<!-- 届く先: nextjs:token -->
`app/token/route.ts` から、Hono と同じ内容の共有のステップのファイルに移した。`grant_type` が文字列かを確かめる内容は変わらない（変数に置いてから読むだけである）。

## parseTokenRequest <!-- nextjs:app/_oidc-provider/endpoints/token/steps/parse-request.ts#parseTokenRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[parse-request]` のブロックと同じ順に、`Content-Type`、重複したパラメーター、`grant_type` を確かめる。同じ 400 の `invalid_request` を、応答を返す代わりに `TokenEndpointError` を投げて `[respond-error]` のブロックに返させる。ボディを読めなかったとき（`null`）は投げて、500 の `server_error` にする。

## persistAccessToken <!-- nextjs:app/_oidc-provider/endpoints/token/steps/persist-access-token.ts#persistAccessToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[persist-access-token]` のブロックと同じレコードを、依存の `accessTokenStore` に保存する。

## resolveTokenAcrAmr <!-- nextjs:app/_oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[resolve-acr-amr]` のブロックと同じ規則で `acr` と `amr` を決める。`acrResolver` は `provider.ts` のモジュール変数ではなく依存から読むが、依存に入るのは同じリゾルバである。

## resolveTokenSubject <!-- nextjs:app/_oidc-provider/endpoints/token/steps/resolve-subject.ts#resolveTokenSubject -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[resolve-subject]` のブロックと同じく、認可コードのレコードかリフレッシュトークンから、サブジェクト、`auth_time`、`nonce` を取り出す。

## respondTokenError <!-- nextjs:app/_oidc-provider/endpoints/token/steps/respond-error.ts#respondTokenError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[respond-error]` のブロックが `oauthError()` で返していたのと同じステータス、ボディ、`WWW-Authenticate` を、キャッシュさせない応答の記述で返す。ステップが投げる `TokenEndpointError`（今までブロックや `grant.ts` が応答で返していた失敗）には、その応答をそのまま返す。

## respondToken <!-- nextjs:app/_oidc-provider/endpoints/token/steps/respond.ts#respondToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `noStoreJson()` と同じく、`Cache-Control: no-store` と `Pragma: no-cache` を付けた応答の記述を返す。レスポンスにするのは `POST` の `toResponse()` である。

## selectTokenSigningKeys <!-- nextjs:app/_oidc-provider/endpoints/token/steps/select-signing-keys.ts#selectTokenSigningKeys -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[select-signing-keys]` のブロックと同じく、クライアントの `id_token_signed_response_alg` の鍵を ID トークンの署名鍵に選び、無ければ 500 の `server_error` にする。クライアントは認証のときに得たものを使わず、依存の `tokenClientResolver` で引き直す。同じリゾルバなので、選ぶ鍵は変わらない。

## validateAuthorizationCodeGrant <!-- nextjs:app/_oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts#validateAuthorizationCodeGrant -->

<!-- 自動要約: app/token/route.ts から移した / 宣言を `validateAuthorizationCodeGrant(params, authenticatedClientId)` から `validateAuthorizationCodeGrant(deps, params, authenticatedClientId)` に変えた / 処理 `const authorizationCodeResolver = deps.authCodeRe…` を足した -->
<!-- 届く先: nextjs:token -->
`app/token/route.ts` から、Hono と同じ内容の共有のステップに移した。`provider.ts` の `resolvers` の代わりに、依存の `authCodeResolver` を受け取る。認可コードを確かめる内容と順序は変わらない。

## validateTokenGrantType <!-- nextjs:app/_oidc-provider/endpoints/token/steps/validate-grant-type.ts#validateTokenGrantType -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップ。今までの `[validate-grant-type]` のブロックと同じく、OP が扱う `grant_type`（`authorization_code` と、機能が加えたグラント）と、クライアントに許したグラントを確かめる。

## redeemCibaRequest <!-- nextjs:app/_oidc-provider/features/ciba/steps/dispatch-ciba.ts#redeemCibaRequest -->

<!-- 自動要約: app/_oidc-provider/features/ciba/grant.ts から移した / 宣言を `redeemCibaRequest(params, client, keys, binding)` から `redeemCibaRequest(deps, params, tokenClient, authenticatedClientId, binding)` に変えた / 条件 `params.grant_type !== CIBA_GRANT_TYPE`: 式を書き換えた / `return undefined`: 式を書き換えた / `oauthError()` の呼び出し を消した / `ResolveAcrAmrInput.acrResolver`、`EndpointResponse.status` の実装 を足した -->
<!-- 届く先: nextjs:token -->
削除した `features/ciba/grant.ts` から、Hono と同じ内容の共有のステップに移した。`dispatchCiba()` と一つになり、`grant_type` が CIBA のものでなければ `undefined` を返す。署名鍵、ストア、`acrResolver` を依存から読み、応答を `respondToken()` の記述で返す。`CibaGrantError` と、ID トークンの署名鍵が無いときの 500 は、応答で返す代わりに `TokenEndpointError` を投げ、`[respond-error]` のブロックが同じステータスとボディにする。ID トークンの鍵を選ぶクライアントは `tokenClientResolver` で引き直すが、同じクライアントになる。

## issueClientCredentialsToken <!-- nextjs:app/_oidc-provider/features/client-credentials/steps/dispatch-client-credentials.ts#issueClientCredentialsToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップで、削除した `features/client-credentials/grant.ts` の `dispatchClientCredentials()` に代わる。確かめる内容、発行するトークン、応答の中身は変わらない。設定、ストア、署名鍵を依存から読み、応答を `respondToken()` の記述で返す。アクセストークンの方式は、`issueAccessToken()` と同じく `config.accessTokenFormat` から選ぶ。

## redeemDeviceCode <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/steps/dispatch-device-code.ts#redeemDeviceCode -->

<!-- 自動要約: app/_oidc-provider/features/device-authorization-grant/grant.ts から移した / 宣言を `redeemDeviceCode(params, client, keys, binding)` から `redeemDeviceCode(deps, params, tokenClient, authenticatedClientId, binding)` に変えた / 条件 `params.grant_type !== DEVICE_CODE_GRANT_TYPE`: 式を書き換えた / `return undefined`: 式を書き換えた / `oauthError()` の呼び出し を消した / `ResolveAcrAmrInput.acrResolver`、`EndpointResponse.status` の実装 を足した -->
<!-- 届く先: nextjs:token -->
削除した `features/device-authorization-grant/grant.ts` から、Hono と同じ内容の共有のステップに移した。`dispatchDeviceCode()` と一つになり、`grant_type` が `device_code` のものでなければ `undefined` を返す。署名鍵、ストア、`acrResolver` を依存から読み、応答を `respondToken()` の記述で返す。`DeviceAuthorizationError` と、ID トークンの署名鍵が無いときの 500 は、応答で返す代わりに `TokenEndpointError` を投げ、`[respond-error]` のブロックが同じステータスとボディにする。

## tokenEndpointErrorOf <!-- nextjs:app/_oidc-provider/features/dpop/error-responses.ts#tokenEndpointErrorOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ関数を足し、`tokenEndpointRejectionOf()` を消した。トークンエンドポイントでの DPoP の検査の失敗を、400 のレスポンスを返す代わりに、同じボディの `TokenEndpointError` にする。DPoP の機能のステップがこれを投げ、`[respond-error]` のブロックが応答にする。どの失敗を 400 にするかは変わらない。

## dpopProofOf <!-- nextjs:app/_oidc-provider/features/dpop/request.ts#dpopProofOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のマッパー。DPoP の機能のステップが読むリクエストのメソッドと `DPoP` ヘッダーの値を、`Request` から取り出す。

## requireTokenDpopNonce <!-- nextjs:app/_oidc-provider/features/dpop/steps/require-dpop-nonce.ts#requireTokenDpopNonce -->

<!-- 自動要約: app/_oidc-provider/features/dpop/token.ts から移した / 宣言を `requireTokenDpopNonce(request)` から `requireTokenDpopNonce(deps, input, responseHeaders)` に変えた / `authorizationServerNonceOf()` の呼び出し: 引数の `deps.` を足した / `return await requireDpopNonce(deps, input.proof, …`: 式を書き換えた / `requireDpopNonce()` の呼び出し を足した / `await requireDpopNonce()` の呼び出し を消した -->
<!-- 届く先: nextjs:token -->
削除した `features/dpop/token.ts` から、Hono と同じ内容の共有のステップに移した。次の nonce は、`setResponseHeader()` で `Request` に預ける代わりに、`POST` が用意した `responseHeaders` の `DPoP-Nonce` に入れ、`toResponse()` が拒否も含めた後のどの応答にも付ける。受け付けた時刻は `WeakMap` に覚えずに戻り値で返し、`token()` が `verifyDpopTokenRequest()` に渡す。拒否は、応答を返す代わりに `tokenEndpointErrorOf()` のエラーを投げる。nonce を求める条件と、nonce を付けない二つの応答（形の不正な `DPoP` ヘッダーの 400 と、短い秘密の 500）は変わらない。

## boundGrantRecordOf <!-- nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#boundGrantRecordOf -->

<!-- 自動要約: app/_oidc-provider/features/dpop/token.ts から移した / 宣言を `boundGrantRecordOf(params)` から `boundGrantRecordOf(deps, params)` に変えた / `return (await deps.authCodeStore.get(params.code)…`: `stores` を `deps` に変えた / `stores.authCodeStore.get()` を `deps.authCodeStore.get()` に置き換えた / `return (await deps.refreshTokenStore.get(params.r…`: `stores` を `deps` に変えた / `stores.refreshTokenStore.get()` を `deps.refreshTokenStore.get()` に置き換えた -->
<!-- 届く先: nextjs:token -->
削除した `features/dpop/token.ts` から、Hono と同じ内容の共有のステップのファイルに移した。`provider.ts` の `stores` の代わりに、依存の `authCodeStore` と `refreshTokenStore` を読む。読む条件は変わらない。

## validateDpopGrantBinding <!-- nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#validateDpopGrantBinding -->

<!-- 自動要約: app/_oidc-provider/features/dpop/token.ts から移した / 宣言を `validateDpopGrantBinding(params, authenticatedClientId, dpopJkt)` から `validateDpopGrantBinding(deps, params, authenticatedClientId, dpopJkt)` に変えた / `boundGrantRecordOf()` の呼び出し を `boundGrantRecordOf()` の呼び出し に置き換えた / `return`: `undefined` を消した / `return undefined` を消した / `throw tokenEndpointErrorOf(…)` を足した -->
<!-- 届く先: nextjs:token -->
削除した `features/dpop/token.ts` から、Hono と同じ内容の共有のステップに移した。依存を受け取って `boundGrantRecordOf()` に渡す。束縛した鍵の DPoP proof が無いときは、400 の応答を返す代わりに `tokenEndpointErrorOf()` のエラーを投げ、`[respond-error]` のブロックが同じ応答にする。確かめる内容は変わらない。

## verifyDpopTokenRequest <!-- nextjs:app/_oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest -->

<!-- 自動要約: app/_oidc-provider/features/dpop/token.ts から移した / 宣言を `verifyDpopTokenRequest(request, tokenClient)` から `verifyDpopTokenRequest(deps, input, tokenClient, dpopNonceCheckedAt)` に変えた / `readDpopProofHeader()` の呼び出し: 引数の 式を書き換えた / `verifyDpopRequestProof()` の呼び出し: 引数 `deps` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: input.method, path: '/token',…` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: request.method, path: '/token…` を消した -->
<!-- 届く先: nextjs:token -->
削除した `features/dpop/token.ts` から、Hono と同じ内容の共有のステップに移した。`Request` の代わりに、マッパー（`dpopProofOf()`）が取り出したメソッドと `DPoP` ヘッダーの値と、`requireTokenDpopNonce()` が返した `dpopNonceCheckedAt` を受け取る。今まで `dpopNonceCheckedAtOf(request)` で読んでいたのと同じ時刻なので、認証の前に受け付けた nonce を、認証の間に古くなったとして拒否しない振る舞いは変わらない。拒否は `dpopRejection` で返す代わりに投げる。proof を確かめる内容と、トークンを束縛する鍵の決め方は変わらない。

## resolveTrustedIdentityProviders <!-- nextjs:app/_oidc-provider/features/id-jag/config.ts#resolveTrustedIdentityProviders -->

<!-- 自動要約: app/_oidc-provider/features/id-jag/grant.ts から移した / 宣言（引数か戻り値の型）を変えた / JSDoc を変えた -->
<!-- 届く先: nextjs:token -->
削除した `features/id-jag/grant.ts` から、Hono と同じく `features/id-jag/config.ts` に移し、ID-JAG を引き換える共有のステップが呼べるように export した。JSDoc に `@spec` を足しただけで、鍵の取得とキャッシュの振る舞いは変わらない。

## issueIdJag <!-- nextjs:app/_oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#issueIdJag -->

<!-- 自動要約: app/_oidc-provider/features/id-jag/grant.ts から移した / 宣言を `issueIdJag(params, client, keys)` から `issueIdJag(deps, params, tokenClient)` に変えた / 条件 `!matchesIdJagIssuanceRequest(params)` を足した（早期リターン） / 処理 `const idJagIssuanceConfig = deps.config` を足した / 処理 `const idJagSigningKeys = deps.signingKeys` を足した / 処理 `let idJagSigningKey` を足した -->
<!-- 届く先: nextjs:token -->
削除した `features/id-jag/grant.ts` から、Hono と同じ内容の共有のステップに移した。`dispatchIdJagIssuance()` と一つになり、ID-JAG を発行するリクエストでなければ、`rejectTokenExchangeWithoutFeature()` を通して `undefined` を返す。設定、署名鍵、`subject_token` を確かめる鍵を依存から読み、応答を `respondToken()` の記述で返す。`IdJagError` と、RS256 の鍵が無いときの 500 は、応答で返す代わりに `TokenEndpointError` を投げる。ステータスとボディは変わらない。

## rejectTokenExchangeWithoutFeature <!-- nextjs:app/_oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#rejectTokenExchangeWithoutFeature -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:token -->
Hono と同じ内容の共有のステップのファイルにある関数。今までの `dispatchIdJagIssuance()` の分岐と同じく、`token-exchange` の機能が無いときに、ID-JAG 以外の `requested_token_type` を求めたトークン交換を 400 の `invalid_request` で拒否する。応答を返す代わりに `TokenEndpointError` を投げる。

## redeemIdJag <!-- nextjs:app/_oidc-provider/features/id-jag/steps/dispatch-id-jag-redemption.ts#redeemIdJag -->

<!-- 自動要約: app/_oidc-provider/features/id-jag/grant.ts から移した / 宣言を `redeemIdJag(params, client, keys, binding)` から `redeemIdJag(deps, params, tokenClient, binding)` に変えた / 条件 `params.grant_type !== JWT_BEARER_GRANT_TYPE` を足した（早期リターン） / `EndpointResponse.status` の実装 を足した / `processIdJagRedemptionRequest()` の呼び出し を消した / `buildAccessTokenAudience()` の呼び出し を消した -->
<!-- 届く先: nextjs:token -->
削除した `features/id-jag/grant.ts` から、Hono と同じ内容の共有のステップに移した。`dispatchIdJagRedemption()` と一つになり、`grant_type` が `jwt-bearer` のものでなければ `undefined` を返す。設定、ストア、署名鍵を依存から読み、応答を `respondToken()` の記述で返す。`IdJagError` は、同じステータスとボディの `TokenEndpointError` にして投げる。ID-JAG を引き換える条件と応答の中身は変わらない。

## decideRefreshTokenIssuance <!-- nextjs:app/_oidc-provider/features/refresh-token/steps/decide-refresh-token-issuance.ts#decideRefreshTokenIssuance -->

<!-- 自動要約: app/_oidc-provider/features/refresh-token/token.ts から移した / 宣言を `decideRefreshTokenIssuance(tokenClient, validatedRequest)` から `decideRefreshTokenIssuance(deps, tokenClient, validatedRequest)` に変えた / 処理 `const config = deps.config` を足した -->
<!-- 届く先: nextjs:token -->
削除した `features/refresh-token/token.ts` から、Hono と同じ内容の共有のステップに移した。`provider.ts` の `config` の代わりに、依存の `config` を読む。リフレッシュトークンを発行するかの判断は変わらない。

## issueRefreshToken <!-- nextjs:app/_oidc-provider/features/refresh-token/steps/issue-refresh-token.ts#issueRefreshToken -->

<!-- 自動要約: app/_oidc-provider/features/refresh-token/token.ts から移した / 宣言を `issueRefreshToken(input)` から `issueRefreshToken(deps, input)` に変えた / 処理 `const refreshTokenStore = deps.refreshTokenStore` を足した / 処理 `const config = deps.config` を足した / `generateRandomString()` の呼び出し を足した / 処理 `const refreshTokenExpiresAt = originalIssuedAt + …` を足した -->
<!-- 届く先: nextjs:token -->
削除した `features/refresh-token/token.ts` から、Hono と同じ内容の共有のステップに移した。依存の `config` と `refreshTokenStore` を読む。保存する値は変わらない。`refresh_token` グラントの `acr` と `amr` は、保存済みの値をこのステップで選ぶ。今までもブロックの `resolveAcrAmr()` が同じ値を返していた。

## revokeRotatedRefreshToken <!-- nextjs:app/_oidc-provider/features/refresh-token/steps/revoke-rotated-refresh-token.ts#revokeRotatedRefreshToken -->

<!-- 自動要約: app/_oidc-provider/features/refresh-token/token.ts から移した / 宣言を `revokeRotatedRefreshToken(params, validatedRequest)` から `revokeRotatedRefreshToken(deps, params, validatedRequest)` に変えた / 条件 `!deps.config.refreshTokenRotationEnabled`: `deps.` を足した / 処理 `const refreshTokenResolver = deps.refreshTokenRes…` を足した / `resolvers.refreshTokenResolver.revokeRe…()` を `refreshTokenResolver.revokeRefreshToken()` に置き換えた -->
<!-- 届く先: nextjs:token -->
削除した `features/refresh-token/token.ts` から、Hono と同じ内容の共有のステップに移した。依存の `config` と `refreshTokenResolver` を読む。ローテーションが有効なときに古いリフレッシュトークンを失効させる振る舞いは変わらない。

## validateRefreshTokenGrant <!-- nextjs:app/_oidc-provider/features/refresh-token/steps/validate-refresh-token-grant.ts#validateRefreshTokenGrant -->

<!-- 自動要約: app/_oidc-provider/features/refresh-token/token.ts から移した / 宣言を `validateRefreshTokenGrant(params, authenticatedClientId, grantType)` から `validateRefreshTokenGrant(deps, params, authenticatedClientId, grantType)` に変えた / 処理 `const refreshTokenResolver = deps.refreshTokenRes…`: 式を書き換えた / 処理 `const authenticationSessionResolver = deps.authen…` を足した / JSDoc を変えた -->
<!-- 届く先: nextjs:token -->
削除した `features/refresh-token/token.ts` から、Hono と同じ内容の共有のステップに移した。依存の `refreshTokenResolver` と `authenticationSessionResolver` を読む。リフレッシュトークンを確かめる内容と順序は変わらない。

## exchangeToken <!-- nextjs:app/_oidc-provider/features/token-exchange/steps/dispatch-token-exchange.ts#exchangeToken -->

<!-- 自動要約: app/_oidc-provider/features/token-exchange/grant.ts から移した / 宣言を `exchangeToken(params, client, keys, binding)` から `exchangeToken(deps, params, tokenClient, binding)` に変えた / 条件 `params.grant_type !== TOKEN_EXCHANGE_GRANT_TYPE` を足した（早期リターン） / `EndpointResponse.status` の実装 を足した / `processTokenExchangeRequest()` の呼び出し を消した / `buildAccessTokenAudience()` の呼び出し を消した -->
<!-- 届く先: nextjs:token -->
削除した `features/token-exchange/grant.ts` から、Hono と同じ内容の共有のステップに移した。`dispatchTokenExchange()` と一つになり、`grant_type` がトークン交換のものでなければ `undefined` を返す。設定、`accessTokenResolver`、ストア、署名鍵を依存から読み、応答を `respondToken()` の記述で返す。`TokenExchangeError` は、同じステータスとボディの `TokenEndpointError` にして投げる。

## POST <!-- nextjs:app/token/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / 処理 `const responseHeaders = {}` を足した / `token()` の呼び出し を足した / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `token()` の呼び出し を `toResponse()` の呼び出し に置き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、署名鍵を読み込めなければ、今までの `[load-signing-keys]` のブロックと同じ 503（`signingKeysUnavailable()`）で応答する。読み込めれば `responseHeaders` を用意して `token()` を呼び、返った応答の記述を `toResponse()` でレスポンスにして、ステップが入れたヘッダー（`DPoP-Nonce`）を付ける。どちらにも、今までどおり `clientCors` のヘッダーを付ける。

## issueHybridIdToken <!-- nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridIdToken -->

<!-- 自動要約: コメントや書き方だけを変えた（木は同じ） -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
コメントだけを変えた。トークンエンドポイントが ID トークンを発行し、独自のクレームを加える場所が `token/route.ts` のブロックから共有のステップ（`endpoints/token/` の `issue-id-token`）に移ったので、参照先を Hono と同じ書き方に直した。

## issueHybridTokens <!-- nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens -->

<!-- 自動要約: コメントや書き方だけを変えた（木は同じ） -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
コメントだけを変えた。ID トークンの署名鍵を選ぶ処理が `token/route.ts` のブロックから共有のステップ（`endpoints/token/` の `select-signing-keys`）に移ったので、参照先を Hono と同じ書き方に直した。

## issueImplicitTokens <!-- nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens -->

<!-- 自動要約: コメントや書き方だけを変えた（木は同じ） -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
コメントだけを変えた。トークンエンドポイントの署名鍵の選び方と、ID トークンに独自のクレームを加える場所が、`token/route.ts` のブロックから共有のステップ（`endpoints/token/` の `select-signing-keys` と `issue-id-token`）に移ったので、参照先を Hono と同じ書き方に直した。

## token <!-- nextjs:app/token/route.ts#token -->

<!-- 自動要約: 宣言を `token(request)` から `token(deps, request, responseHeaders)` に変えた / ステップ「トークンリクエストを解析する」 を足した / `requireTokenDpopNonce()` の呼び出し を `requireTokenDpopNonce()` の呼び出し に置き換えた / `dpopProofOf()` の呼び出し を足した（2 箇所） / 条件 `dpopNonceRejection` を消した / `extractClientCredentials()` の呼び出し を `authenticateTokenClient()` の呼び出し に置き換えた -->
<!-- 届く先: nextjs:token -->
トークンエンドポイントのブロックを、Hono のパイプラインと同じ marker と並びで共有のステップを呼ぶ形にした関数。依存、リクエスト、`POST` が用意した `responseHeaders` を受け取り、応答の記述を返す。リクエストの値はマッパー（`tokenRequestOf()`、`dpopProofOf()`）で取り出してステップに渡し、ブロックの間の値は戻り値で受け渡す。ステップが投げたエラーは `[respond-error]` のブロックが OAuth のエラーレスポンスにする。機能のグラントのブロックが応答したら後のブロックを通らない形は変わらない。`[load-signing-keys]` のブロックは、依存の組み立て（`provider.ts` の `dependencies()`）に移った。署名鍵の検証（`validateSigningKeySet()` から呼ぶ core の `assertKeyStrength()` など）は `POST` が呼ぶ `dependencies()` の中で行うので、このエンドポイントの根からは届かなくなる。ディスカバリーと同じく、鍵をアプリのミドルウェアで読む Hono と同じで、根から届く core の関数は Hono のトークンエンドポイントと同じになる。

## userinfo <!-- hono:oidc-provider/endpoints/userinfo/pipeline.ts#userinfo -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:userinfo -->
UserInfo エンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。
ルートは `dependenciesOf()`、`c.req.raw` と、ハンドラーが持つ `responseHeaders` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。
Bearer のブロックと dpop の機能のブロックが同じボディを見るので、ボディはブロックの前でマッパー（`userInfoRequestOf()`）が一度だけ読み、取り出した値（`userInfoRequest`）を両方に渡す。マッパーは投げないので、`try` の外に置いても失敗の応答は変わらない。
dpop の機能のブロックは、`DPoP-Nonce` を `responseHeaders` に入れる。リクエストコンテキストには何も入れない。
ブロックの並び、マーカー、チャレンジ（`challenges`）の持ち回り方は変えない。
地図の根は、ハンドラーからブロックを持つこの関数に移る。ルートの登録の行は、移す前と同じく理由付きの追えない配線として残る。

<!-- 関連するテスト（66）: should let a browser read WWW-Authenticate on the 401 of a cross-origin /userinfo request / should allow only the configured corsOrigins on /userinfo / should let the client read the response headers the features name on the answer of a protected endpoint / should exchange a code without the openid scope for an access token without an ID Token / should issue a token the UserInfo endpoint refuses with insufficient_scope / should answer GET with the claims of the granted scopes as uncacheable JSON / should answer POST with the token in the form body / should answer application/jwt for a client that registered userinfo_signed_response_alg / should answer a request without a token with 401 and challenges without an error / should answer a token without the openid scope with 403 insufficient_scope ほか 56。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: UserInfo の応答（ステータス、ボディ、`WWW-Authenticate`、`DPoP-Nonce`、no-store）は変わらないので、アプリを通す既存のテストは移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数に合わせて直し、マッパーのテスト（request.test.ts）を足した。

## userInfoRequestOf <!-- hono:oidc-provider/endpoints/userinfo/request.ts#userInfoRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:userinfo -->
UserInfo リクエストから、ステップが読む値（HTTP メソッド、`Authorization`、`Content-Type`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、フォームの POST なら Bearer と dpop のステップが 400 の `invalid_request` にする（移す前の、ボディを読めないときと同じ応答）。
投げずに生の値を返し、確かめるのはステップに任せる。

## buildUserInfoResponse <!-- hono:oidc-provider/endpoints/userinfo/steps/build-response.ts#buildUserInfoResponse -->

<!-- 自動要約: 宣言を `buildUserInfoResponse(c, tokenInfo, claims)` から `buildUserInfoResponse(deps, tokenInfo, claims)` に変えた / `()` の呼び出し: `deps.` を足した / `()` の呼び出し: `,` を消した / `selectSigningKeyByAlg()` の呼び出し: 引数の `deps.` を足した / `generateUserInfoJwt()` の呼び出し: 引数の `deps.` を足した / 処理 `const clientResolver = c.get('clientResolver')` を消した -->
<!-- 届く先: hono:userinfo -->
リクエストコンテキストではなく、使う依存（`clientResolver`、`config`、`userinfoSigningKeys`）だけを受け取る。
依存の `userinfoSigningKeys` は必ず配列なので、`c.get()` の値が無いときの `?? []` は要らなくなる。
JSON と署名した JWT を選ぶ条件、鍵の選び方、鍵が無いときの 500 は変えない。

## parseUserInfoRequest <!-- hono:oidc-provider/endpoints/userinfo/steps/parse-access-token.ts#parseUserInfoRequest -->

<!-- 自動要約: 宣言を `parseUserInfoRequest(c)` から `parseUserInfoRequest(input)` に変えた / `readBearerToken()` の呼び出し を足した / 条件 `input.method === 'POST'` を足した / 処理 `let headerToken = ''` を消した / 例外の捕捉 を消した / JSDoc を変えた -->
<!-- 届く先: hono:userinfo -->
リクエストコンテキストを受け取らず、マッパー（`userInfoRequestOf()`）が取り出した値を受け取る同期の関数にする。
ボディを読めなかったときの 400 の `invalid_request`（チャレンジなし）は、フォームの POST でボディが `null` のときに投げる。移す前も、ボディを読むのはフォームの POST のときだけだったので、応答は変わらない。
ヘッダーとボディのトークンの読み方、二つの方法を使ったときの 400、トークンが無いときの 401 は変えない。

## resolveUserInfoToken <!-- hono:oidc-provider/endpoints/userinfo/steps/resolve-access-token.ts#resolveUserInfoToken -->

<!-- 自動要約: 宣言を `resolveUserInfoToken(c, accessToken)` から `resolveUserInfoToken(deps, accessToken)` に変えた / `resolveUserInfoAccessToken()` の呼び出し: 引数の `deps.` を足した / `validateUserInfoAudience()` の呼び出し: 引数の ``${c.get('config').issuer}/userinfo`` を ``${deps.config.issuer}/userinfo`` に変えた / 処理 `const accessTokenResolver = c.get('accessTokenRes…` を消した -->
<!-- 届く先: hono:userinfo -->
リクエストコンテキストではなく、使う依存（`accessTokenResolver`、`config`）だけを受け取る。
トークンを確かめる順（登録、期限、`openid` スコープ、オーディエンス）と、そのエラーは変えない。

## resolveUserInfoResponseClaims <!-- hono:oidc-provider/endpoints/userinfo/steps/resolve-claims.ts#resolveUserInfoResponseClaims -->

<!-- 自動要約: 宣言を `resolveUserInfoResponseClaims(c, tokenInfo)` から `resolveUserInfoResponseClaims(deps, tokenInfo)` に変えた / `resolveUserInfoClaims()` の呼び出し: 引数の `deps.` を足した / 処理 `const userClaimsResolver = c.get('userClaimsResol…` を消した -->
<!-- 届く先: hono:userinfo -->
リクエストコンテキストではなく、使う依存（`userClaimsResolver`）だけを受け取る。
スコープでクレームを絞り、個別に要求されたクレームを重ねる規則は変えない。

## respondUserInfoError <!-- hono:oidc-provider/endpoints/userinfo/steps/respond-error.ts#respondUserInfoError -->

<!-- 自動要約: 宣言を `respondUserInfoError(c, error, challenges)` から `respondUserInfoError(error, challenges)` に変えた / `return respondUserInfo(error.response)`: 引数 `c` を消した / `respondUserInfo()` の呼び出し: 引数 `c` を消した（4 箇所） / `return respondUserInfo({ ...error.response, heade…`: 引数 `c` を消した / `return respondUserInfo({ status, body, headers })`: 引数 `c` を消した / `return respondUserInfo({ status, body })`: 引数 `c` を消した -->
<!-- 届く先: hono:userinfo -->
フレームワークのレスポンスを作らず、エラーのレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、チャレンジ（`WWW-Authenticate`）と、キャッシュさせないヘッダーは変えない。

## respondUserInfo <!-- hono:oidc-provider/endpoints/userinfo/steps/respond.ts#respondUserInfo -->

<!-- 自動要約: 宣言を `respondUserInfo(c, response)` から `respondUserInfo(response)` に変えた / 処理 `const headers = { Cache-Control, Pragma, ...respo…`: 式を書き換えた / `return { ...response, headers }`: 式を書き換えた / `return { ...response, body, headers }`: 式を書き換えた / 処理 `c.header('Pragma', 'no-cache')` を消した / 繰り返し `for (const [name, value] of Object.entries(respon…` を消した -->
<!-- 届く先: hono:userinfo -->
フレームワークのレスポンスを作らず、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。
レスポンスが指定したヘッダーが同じ名前なら優先する順と、ボディが無いときの空のオブジェクトは変えない。レスポンスにするのは縁の `sendResponse()` で、CORS のミドルウェアが付けたヘッダーも残る。

## provideDpopNonce <!-- hono:oidc-provider/features/dpop/server-nonce.ts#provideDpopNonce -->

<!-- 自動要約: 宣言を `provideDpopNonce(c, server)` から `provideDpopNonce(deps, server, responseHeaders)` に変えた / `dpopNonceKeyOf()` の呼び出し: 引数の 式を書き換えた / `c.header()` を `responseHeaders['DPoP-Nonce'] = await i…()` に置き換えた / `issueDpopNonce()` の呼び出し: 引数 `key` を足した / `issueDpopNonce()` の呼び出し: 引数 `{ server, issuer: deps.config.issuer }` を足した / `issueDpopNonce()` の呼び出し: 引数 `Math.floor(Date.now() / 1000)` を足した -->
<!-- 届く先: hono:userinfo -->
次の nonce を `c.header()` で付けず、ハンドラーが持つレスポンスヘッダー（`responseHeaders`）に入れる。nonce の秘密と issuer は依存（`dpopNonceSecret`、`config`）から読む。
`requireDpopNonce()` と同じ形で、ハンドラーが、この後で返すどのレスポンスにも nonce を付ける。秘密が 32 バイトより短いときに nonce を入れる前に投げる順は変えない。

## formBodyHasAccessToken <!-- hono:oidc-provider/features/dpop/steps/read-dpop-access-token.ts#formBodyHasAccessToken -->

<!-- 自動要約: 宣言を `formBodyHasAccessToken(c)` から `formBodyHasAccessToken(input)` に変えた / 条件 `input.method !== 'POST'`: `c.req` を `input` に変えた / 処理 `const mediaType = (input.contentType ?? '').toLow…`: `c.req` を `input` に変えた / 処理 `const mediaType = (input.contentType ?? '').toLow…`: `header('Content-Type')` を `contentType` に変えた / 条件 `input.body === null` を足した（失敗で抜ける） / `return new URLSearchParams(input.body).getAll('ac…`: `input.` を足した -->
<!-- 届く先: hono:userinfo -->
ボディを自分で読まず、ハンドラーがブロックの前に一度だけ読んだ値（`input.body`）を見る。Bearer のステップも同じ値を見るので、ボディを二度読むことはない。
ボディを読めなかった（`null`）フォームの POST は、移す前と同じくチャレンジの付かない 400 の `invalid_request` にする。

<!-- 関連するテスト（66）: should let a browser read WWW-Authenticate on the 401 of a cross-origin /userinfo request / should allow only the configured corsOrigins on /userinfo / should let the client read the response headers the features name on the answer of a protected endpoint / should exchange a code without the openid scope for an access token without an ID Token / should issue a token the UserInfo endpoint refuses with insufficient_scope / should answer GET with the claims of the granted scopes as uncacheable JSON / should answer POST with the token in the form body / should answer application/jwt for a client that registered userinfo_signed_response_alg / should answer a request without a token with 401 and challenges without an error / should answer a token without the openid scope with 403 insufficient_scope ほか 56。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: UserInfo の応答は変わらないので、アプリを通す既存のテスト（フォームのボディの `access_token` を添えた DPoP スキームのリクエストの拒否を含む）は移す前と同じ応答を返すことの確かめに使う。

## readDpopUserInfoRequest <!-- hono:oidc-provider/features/dpop/steps/read-dpop-access-token.ts#readDpopUserInfoRequest -->

<!-- 自動要約: 宣言を `readDpopUserInfoRequest(c, challenges)` から `readDpopUserInfoRequest(deps, input, proof, challenges, responseHeaders)` に変えた / `challenges.offered.push()` の呼び出し: 引数の 式を書き換えた / `dpopSigningAlgsOf()` の呼び出し: 引数の 式を書き換えた / 条件 `namesBearerAndDpopSchemes(input.authorization)`: `input.` を足した / `namesBearerAndDpopSchemes()` の呼び出し: 引数の `input.` を足した / `readDpopAuthorization()` の呼び出し: 引数の `input.` を足した -->
<!-- 届く先: hono:userinfo -->
リクエストコンテキストではなく、依存、Bearer のステップと同じマッパーの値（`userInfoRequest`）、dpop の機能のマッパーの値（`dpopProofOf()`）、チャレンジとレスポンスヘッダーを受け取る。
次の nonce は `provideDpopNonce()` が `responseHeaders` に入れ、DPoP proof の検査には依存をそのまま渡す。
チャレンジを足す順、両方のスキームで送ったリクエストの拒否、nonce を確かめる前に渡すことは変えない。

## handler <!-- hono:oidc-provider/endpoints/userinfo/pipeline.ts#handler -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 処理 `const responseHeaders = {}`: `challenges` を `responseHeaders` に変えた / 処理 `const responseHeaders = {}`: `UserInfoChallenges` を `ResponseHeaders` に変えた / 処理 `const responseHeaders = {}`: `offered: [BEARER_CHALLENGE], scheme: BE…` を消した / `return sendResponse(…)` を足した / 例外の捕捉 を消した -->
<!-- 届く先: なし -->
ルートのハンドラーを、依存、`c.req.raw` と `responseHeaders` を `userinfo()` に渡し、返った記述を `sendResponse()` でレスポンスにするだけの縁にする。
GET と POST の両方に登録するので、token のようにルートの中に書かず、名前を付けた関数にしている。引数の型は Hono の `Context` ではなく形（`RouterContext` と `req.raw`）で書き、CLI が生成する Express と Fastify の `WebContext` でもそのまま使えるようにする。

## userInfoRequestOf <!-- nextjs:app/_oidc-provider/endpoints/userinfo/request.ts#userInfoRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:userinfo -->
Hono の `endpoints/userinfo/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`userinfo()` が受け取った `Request` から、ステップが読む HTTP メソッド、`Authorization`、`Content-Type` とボディを取り出す。Bearer のブロックと dpop の機能のブロックが同じボディを見るので、ボディはブロックの前で一度だけ読み、読めなければ `null` を返す。今までは dpop のブロックと Bearer のブロックのどちらか一方だけがボディを読むように分けていた。

## buildUserInfoResponse <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/build-response.ts#buildUserInfoResponse -->

<!-- 自動要約: app/userinfo/route.ts から移した / 宣言を `buildUserInfoResponse(clientId, claims, keys)` から `buildUserInfoResponse(deps, tokenInfo, claims)` に変えた / `()` の呼び出し: `deps.` を足した / `()` の呼び出し: `tokenInfo.` を足した / 処理 `const requestedUserinfoAlg = client?.userinfoSign…`: `alg` を `requestedUserinfoAlg` に変えた / 条件 `!requestedUserinfoAlg`: `client || !alg` を `requestedUserinfoAlg` に変えた -->
<!-- 届く先: nextjs:userinfo -->
`route.ts` の関数を、Hono と同じ内容の共有のステップに移した。クライアント、設定、UserInfo の署名鍵を、`provider.ts` のモジュール変数と `[load-signing-keys]` のブロックの鍵の代わりに依存（`clientResolver`、`config`、`userinfoSigningKeys`）から読む。JSON と署名した JWT を選ぶ条件（クライアントがもう登録されていなければ JSON）、鍵の選び方、鍵が無いときの 500 は変わらない。

## parseUserInfoRequest <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/parse-access-token.ts#parseUserInfoRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:userinfo -->
Hono と同じ内容の共有のステップ。今までの `route.ts` の `parseBearerAccessToken()` と `extractAccessToken()` の代わりに、マッパーが取り出した値からトークンを読む。ヘッダーとフォームのボディの読み方、二つの方法を使ったときの 400、トークンが無いときの 401、フォームの POST のボディを読めないときのチャレンジの付かない 400 は変わらない。ボディに `access_token` を繰り返したリクエストだけは、Hono と同じく最後の値を読む（今までの Next.js は最初の値を読んだ）。

## readBearerToken <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/parse-access-token.ts#readBearerToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:userinfo -->
共有のステップのファイルの中の関数で、Hono と同じく `Authorization` の値から Bearer のトークンを読む。`http.ts` の同じ名前の関数と同じ規則で、`http.ts` の関数は登録エンドポイントが今も使う。共有のファイルは `http.ts` を読まないので、ステップのファイルに置く。

## resolveUserInfoToken <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/resolve-access-token.ts#resolveUserInfoToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:userinfo -->
Hono と同じ内容の共有のステップ。今までの `[resolve-access-token]` のブロックと同じ順に、トークンの登録、期限、`openid` スコープ、オーディエンスを確かめる。リゾルバと issuer は `provider.ts` のモジュール変数の代わりに依存（`accessTokenResolver`、`config`）から読む。どちらも同じオブジェクトである。

## resolveUserInfoResponseClaims <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/resolve-claims.ts#resolveUserInfoResponseClaims -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:userinfo -->
Hono と同じ内容の共有のステップ。今までの `[resolve-claims]` のブロックと同じく、スコープでクレームを絞り、個別に要求されたクレームを重ねる。リゾルバは依存（`userClaimsResolver`）から読む。

## respondUserInfoError <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/respond-error.ts#respondUserInfoError -->

<!-- 自動要約: app/userinfo/route.ts から移した / 宣言（引数か戻り値の型）を変えた / JSDoc を変えた -->
<!-- 届く先: nextjs:userinfo -->
`route.ts` の関数を、Hono と同じ内容の共有のステップに移した。HTTP のレスポンスの代わりに、エラーのレスポンスを記述として返す。投げられた値ごとのステータス、ボディ、チャレンジと、キャッシュさせないヘッダーは変わらない。

## respondUserInfo <!-- nextjs:app/_oidc-provider/endpoints/userinfo/steps/respond.ts#respondUserInfo -->

<!-- 自動要約: app/userinfo/route.ts から移した / 宣言（引数か戻り値の型）を変えた / 処理 `const headers = { Cache-Control, Pragma, ...respo…` を足した / `return { ...response, headers }`: 式を書き換えた / `return { ...response, body, headers }`: 式を書き換えた / `noStoreJson()` の呼び出し を消した -->
<!-- 届く先: nextjs:userinfo -->
`route.ts` の関数を、Hono と同じ内容の共有のステップに移した。今までの `noStoreJson()` と同じく、`Cache-Control: no-store` と `Pragma: no-cache` を付けた応答の記述を返す（ボディが無ければ空のオブジェクト）。レスポンスにするのは `GET` と `POST` の `toResponse()` である。

## provideDpopNonce <!-- nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#provideDpopNonce -->

<!-- 自動要約: 宣言を `provideDpopNonce(request, server)` から `provideDpopNonce(deps, server, responseHeaders)` に変えた / `dpopNonceKeyOf()` の呼び出し: 引数の `process.env` を `deps` に変えた / `dpopNonceKeyOf()` の呼び出し: 引数の `OIDC_DPOP_NONCE_SECRET` を `dpopNonceSecret` に変えた / `setResponseHeader()` の呼び出し を `issueDpopNonce()` の呼び出し に置き換えた / `issueDpopNonce()` の呼び出し を消した / JSDoc を変えた -->
<!-- 届く先: nextjs:userinfo -->
Hono と同じ形にした。`request` の代わりにレスポンスヘッダーを受け取り、次の nonce をその `DPoP-Nonce` に入れる。`setResponseHeader()` で `request` に預けなくてよくなったので、UserInfo エンドポイントは `withCors()` が読む `WeakMap` を使わない。秘密が短いときに nonce を入れずに投げる順は変わらない。

## formBodyHasAccessToken <!-- nextjs:app/_oidc-provider/features/dpop/steps/read-dpop-access-token.ts#formBodyHasAccessToken -->

<!-- 自動要約: app/_oidc-provider/features/dpop/userinfo.ts から移した / 宣言を `formBodyHasAccessToken(request)` から `formBodyHasAccessToken(input)` に変えた / 条件 `input.method !== 'POST'`: `request` を `input` に変えた / 処理 `const mediaType = (input.contentType ?? '').toLow…`: `request.headers` を `input` に変えた / 処理 `const mediaType = (input.contentType ?? '').toLow…`: `get('Content-Type')` を `contentType` に変えた / 条件 `input.body === null` を足した（失敗で抜ける） -->
<!-- 届く先: nextjs:userinfo -->
`features/dpop/userinfo.ts` の関数を、Hono と同じ内容の共有のステップに移した。ボディを自分で読まず、`userinfo()` がブロックの前で一度だけ読んだ値を見る。フォームの POST のボディを読めなかったときのチャレンジの付かない 400 は変わらない。

## readDpopUserInfoRequest <!-- nextjs:app/_oidc-provider/features/dpop/steps/read-dpop-access-token.ts#readDpopUserInfoRequest -->

<!-- 自動要約: app/_oidc-provider/features/dpop/userinfo.ts から移した / 宣言を `readDpopUserInfoRequest(request, challenges)` から `readDpopUserInfoRequest(deps, input, proof, challenges, responseHeaders)` に変えた / `challenges.offered.push()` の呼び出し: 引数の `deps.` を足した / `dpopSigningAlgsOf()` の呼び出し: 引数の `deps.` を足した / 条件 `namesBearerAndDpopSchemes(input.authorization)`: `input.` を足した / `namesBearerAndDpopSchemes()` の呼び出し: 引数の `input.` を足した -->
<!-- 届く先: nextjs:userinfo -->
`features/dpop/userinfo.ts` の関数を、Hono と同じ内容の共有のステップに移した。`request` と `provider.ts` の `assembledDependencies` の代わりに、依存、マッパーの値、`DPoP` ヘッダーの値、チャレンジ、レスポンスヘッダーを受け取る。チャレンジを足す順、両方のスキームで送ったリクエストの拒否、nonce を確かめる前に渡すことは変わらない。

## userinfo <!-- nextjs:app/userinfo/route.ts#userinfo -->

<!-- 自動要約: 宣言を `userinfo(request)` から `userinfo(deps, request, responseHeaders)` に変えた / `userInfoRequestOf()` の呼び出し を足した / `readDpopUserInfoRequest()` の呼び出し を `readDpopUserInfoRequest()` の呼び出し に置き換えた / `dpopProofOf()` の呼び出し を足した / 条件 `dpopAccessToken`: `dpopAccessToken ??()` を `dpopAccessToken ?? parseUserInfoRequest()` に置き換えた / 条件 `dpopAccessToken`: 引数の 式を書き換えた -->
<!-- 届く先: nextjs:userinfo -->
UserInfo エンドポイントのブロックを、Hono のパイプラインと同じ marker と並びで共有のステップを呼ぶ形にした関数。依存、リクエスト、`GET` と `POST` が用意した `responseHeaders` を受け取り、応答の記述を返す。リクエストの値はマッパー（`userInfoRequestOf()`、`dpopProofOf()`）で取り出してステップに渡す。`[load-signing-keys]` のブロックは、依存の組み立て（`provider.ts` の `dependencies()`）に移った。署名鍵の検証は `respondToUserInfo()` が呼ぶ `dependencies()` の中で行うので、このエンドポイントの根からは届かなくなる。トークンエンドポイントと同じく、根から届く core の関数は Hono の UserInfo エンドポイントと同じになる。

## GET <!-- nextjs:app/userinfo/route.ts#GET -->

<!-- 自動要約: `return withCors(request, clientCors, …)`: 引数の `userinfo` を `respondToUserInfo` に変えた / `userinfo()` の呼び出し を `respondToUserInfo()` の呼び出し に置き換えた / `withCors()` の呼び出し: 引数の `userinfo` を `respondToUserInfo` に変えた / JSDoc を変えた -->
<!-- 届く先: なし -->
依存を受け取ってレスポンスにする処理を `respondToUserInfo()` に移し、その結果に今までどおり `clientCors` のヘッダーを付ける。

## POST <!-- nextjs:app/userinfo/route.ts#POST -->

<!-- 自動要約: `return withCors(request, clientCors, …)`: 引数の `userinfo` を `respondToUserInfo` に変えた / `userinfo()` の呼び出し を `respondToUserInfo()` の呼び出し に置き換えた / `withCors()` の呼び出し: 引数の `userinfo` を `respondToUserInfo` に変えた / JSDoc を変えた -->
<!-- 届く先: なし -->
`GET` と同じく、`respondToUserInfo()` の結果に `clientCors` のヘッダーを付ける。

## respondToUserInfo <!-- nextjs:app/userinfo/route.ts#respondToUserInfo -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`GET` と `POST` が同じことをするので、一つにまとめた縁の関数。依存を `dependencies()` で受け取り、署名鍵を読み込めなければ、今までの `[load-signing-keys]` のブロックと同じ 503（`signingKeysUnavailable()`）で応答する。読み込めれば `responseHeaders` を用意して `userinfo()` を呼び、返った応答の記述を `toResponse()` でレスポンスにして、ステップが入れたヘッダー（`DPoP-Nonce`）を付ける。

## introspect <!-- hono:oidc-provider/features/introspection/endpoints/introspection/pipeline.ts#introspect -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:introspection -->
イントロスペクションエンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。
ルートは `dependenciesOf()` と `c.req.raw` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。どの応答にも付けるヘッダーは無いので、`responseHeaders` は持たない。
jwt-introspection-response の機能のブロックは、`Accept` ヘッダーをそのマッパー（`introspectionJwtRequestOf()`）で受け取り、署名付きの JWT の記述を返す。
ブロックの並び、マーカー、機能のブロックが応答したら後のブロックを通らない形は変えない。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

<!-- 関連するテスト（20）: should apply corsOrigins to an endpoint a feature registered as protected / should mount the endpoints of the enabled features / should issue a token the introspection endpoint reports active for the client / should report the cnf and the token_type DPoP of a bound access token / should report a Bearer access token without cnf / should describe an active access token to an authenticated confidential client / should answer { active: false } for a token the provider never issued / should answer a signed JWT when the caller accepts application/token-introspection+jwt / should describe the key and the token_type of an access token bound to a key / should sign the key and the token_type of an access token bound to a key into the JWT response ほか 10。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: イントロスペクションの応答（ステータス、ボディ、署名付きの JWT、`WWW-Authenticate`、no-store）は変わらないので、アプリを通す既存のテストは移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数に合わせて直し、二つのマッパーのテスト（request.test.ts）を足した。

## introspectionRequestOf <!-- hono:oidc-provider/features/introspection/endpoints/introspection/request.ts#introspectionRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:introspection -->
イントロスペクションリクエストから、ステップが読む値（`Content-Type`、`Authorization`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読み、`Content-Type` を確かめる前に読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parseIntrospectionRequest()` が 500 の `server_error` にする。
投げずに生の値を返し、確かめるのはステップに任せる。

## parseIntrospectionRequest <!-- hono:oidc-provider/features/introspection/endpoints/introspection/steps/parse-request.ts#parseIntrospectionRequest -->

<!-- 自動要約: 宣言を `parseIntrospectionRequest(c)` から `parseIntrospectionRequest(input)` に変えた / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: 式を書き換えた / `isFormUrlEncoded()` の呼び出し: 引数の 式を書き換えた / 条件 `input.body === null` を足した（失敗で抜ける） / 処理 `const params = Object.fromEntries(new URLSearchPa…`: 引数の 式を書き換えた / `return { params, authorization }`: `: input.authorization ?? ''` を足した -->
<!-- 届く先: hono:introspection -->
リクエストコンテキストを受け取らず、マッパー（`introspectionRequestOf()`）が取り出した値を受け取る同期の関数にする。
`Content-Type` を最初に確かめる順は変えない。ボディを読めなかったとき（`null`）は、移す前に `c.req.text()` が投げたときと同じく、投げて 500 の `server_error` にする。
ボディの解析（繰り返したパラメーターは最後の値）は変えない。値を文字列にし直す処理は、`URLSearchParams` の値がもともと文字列なので除いた。

## resolveIntrospectedToken <!-- hono:oidc-provider/features/introspection/endpoints/introspection/steps/resolve-token.ts#resolveIntrospectedToken -->

<!-- 自動要約: 宣言を `resolveIntrospectedToken(c, params, authenticatedClientId)` から `resolveIntrospectedToken(deps, params, authenticatedClientId)` に変えた / 処理 `const accessTokenResolver = deps.introspectionAcc…`: 式を書き換えた / 処理 `const refreshTokenResolver = deps.introspectionRe…`: 式を書き換えた -->
<!-- 届く先: hono:introspection -->
リクエストコンテキストではなく、使う依存（`introspectionAccessTokenResolver`、`introspectionRefreshTokenResolver`）だけを受け取る。どちらも introspection の機能が依存に足すリゾルバで、今まで `c.get()` で読んでいたものと同じである。
`token` と認証の確認、`token_type_hint` で探す順は変えない。

## respondIntrospectionError <!-- hono:oidc-provider/features/introspection/endpoints/introspection/steps/respond-error.ts#respondIntrospectionError -->

<!-- 自動要約: 宣言を `respondIntrospectionError(c, error)` から `respondIntrospectionError(error)` に変えた / `return respondIntrospection(error.response)`: 引数 `c` を消した / `respondIntrospection()` の呼び出し: 引数 `c` を消した（3 箇所） / `return respondIntrospection({ status, body, heade…`: 引数 `c` を消した / `return respondIntrospection({ status, body })`: 引数 `c` を消した / JSDoc を変えた -->
<!-- 届く先: hono:introspection -->
フレームワークのレスポンスを作らず、OAuth のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、`WWW-Authenticate` と、キャッシュさせないヘッダーは変えない。

## respondIntrospection <!-- hono:oidc-provider/features/introspection/endpoints/introspection/steps/respond.ts#respondIntrospection -->

<!-- 自動要約: 宣言を `respondIntrospection(c, response)` から `respondIntrospection(response)` に変えた / 処理 `const headers = { Cache-Control, Pragma, ...respo…`: 式を書き換えた / `return { ...response, headers }`: 式を書き換えた / `return { ...response, body, headers }`: 式を書き換えた / 処理 `c.header('Pragma', 'no-cache')` を消した / 繰り返し `for (const [name, value] of Object.entries(respon…` を消した -->
<!-- 届く先: hono:introspection -->
フレームワークのレスポンスを作らず、`Cache-Control: no-store` と `Pragma: no-cache` を付けた記述を返す。
レスポンスが指定したヘッダーが同じ名前なら優先する順、`text` のボディ（署名付きの JWT）をそのまま返すこと、ボディが無いときの空のオブジェクトは変えない。レスポンスにするのは縁の `sendResponse()` で、CORS のミドルウェアが付けたヘッダーも残る。

## introspectionJwtRequestOf <!-- hono:oidc-provider/features/jwt-introspection-response/request.ts#introspectionJwtRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:introspection -->
jwt-introspection-response の機能のステップが読む値（`Accept` ヘッダーの値）を、Web 標準の `Request` から取り出すマッパーを足す。
この機能を外すと、CLI はブロックと一緒にこのファイルの import も消す。署名付きの JWT を求めているかどうかを確かめるのは、ステップに任せる。

## signIntrospectionResponse <!-- hono:oidc-provider/features/jwt-introspection-response/steps/sign-response.ts#signIntrospectionResponse -->

<!-- 自動要約: 宣言を `signIntrospectionResponse(c, introspection, authenticatedClientId)` から `signIntrospectionResponse(deps, input, introspection, authenticatedClientId)` に変えた / 条件 `!acceptsIntrospectionJwt(input.accept ?? undefine…`: 式を書き換えた / `acceptsIntrospectionJwt()` の呼び出し: 引数の 式を書き換えた / `selectSigningKeyByAlg()` の呼び出し: 引数の `introspectionSigningKeys` を `deps.signingKeys` に変えた / `createIntrospectionResponseJwt()` の呼び出し: 引数の `c` を `deps` に変えた / `createIntrospectionResponseJwt()` の呼び出し: 引数の `get('config')` を `config` に変えた -->
<!-- 届く先: hono:introspection -->
リクエストコンテキストではなく、使う依存（`config`、`signingKeys`）と、マッパーが取り出した `Accept` の値を受け取る。
応答をフレームワークのレスポンスで返さず、`respondIntrospection()` の記述で返す。
依存の `signingKeys` は必ず配列なので、`c.get()` の値が無いときの `?? []` は要らなくなる。JWT にする内容、呼び出し元に見せる範囲、RS256 の鍵を選ぶことと、鍵が無いときに投げることは変えない。

## authenticateIntrospectionClient <!-- hono:oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient -->

<!-- 自動要約: 宣言を `authenticateIntrospectionClient(c, params, authorization)` から `authenticateIntrospectionClient(deps, params, authorization)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:introspection -->
リクエストコンテキストではなく、使う依存（クライアントの認証の依存と `tokenClientResolver`）だけを受け取り、共有の `verifyPresentedClientCredential()` にそのまま渡す。
前の変更で `dependenciesOf(c)` で渡していた、移行の形を終える。クライアントを認証する内容と順序、パブリッククライアントを拒む確認は変えない。

## introspect <!-- nextjs:app/(introspection)/introspect/route.ts#introspect -->

<!-- 自動要約: 宣言を `introspect(request)` から `introspect(deps, request)` に変えた / ステップ「イントロスペクションリクエストを解析する」 を足した / `extractClientCredentials()` の呼び出し を `authenticateIntrospectionClient()` の呼び出し に置き換えた / `resolveAuthenticatedTokenClient()` の呼び出し を消した / `validateClientAuthMethod()` の呼び出し を消した / `await verifyPresentedClientCredential()` の呼び出し を消した -->
<!-- 届く先: nextjs:introspection -->
イントロスペクションエンドポイントのブロックを、Hono のパイプラインと同じ marker と並びで共有のステップを呼ぶ形にした関数。依存とリクエストを受け取り、応答の記述を返す。リクエストの値はマッパー（`introspectionRequestOf()`、`introspectionJwtRequestOf()`）で取り出してステップに渡し、ブロックの間の値は戻り値で受け渡す。ステップが投げたエラーは `[respond-error]` のブロックが OAuth のエラーレスポンスにする。
jwt-introspection-response の機能のブロックの id は、Hono と同じ `sign-response` になる（今までは `respond-jwt`）。機能のブロックが応答したら後のブロックを通らない形は変わらない。
今まで `try` の外にあった `[parse-request]` のブロックも `try` の中に入る。ボディを読めないリクエストは、Next.js の既定の 500 ではなく、キャッシュさせない 500 の `server_error`（JSON）になる。
`[load-signing-keys]` のブロックは、依存の組み立て（`provider.ts` の `dependencies()`）に移った。署名鍵の検証は `POST` が呼ぶ `dependencies()` の中で行うので、このエンドポイントの根からは届かなくなる。トークンエンドポイントと同じく、根から届く core の関数は Hono のイントロスペクションエンドポイントと同じになる。

## introspectionRequestOf <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/request.ts#introspectionRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono の `features/introspection/endpoints/introspection/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`introspect()` が受け取った `Request` から、ステップが読む `Content-Type`、`Authorization` とボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。
今までのブロックは `Content-Type` を確かめてからボディを読んだが、これからは確かめる前に読む。応答は変わらない。
今までのブロックはボディを読めないと `introspect()` の外まで投げ、Next.js の既定の 500 になっていた。これからは `parseIntrospectionRequest()` が、Hono と同じキャッシュさせない 500 の `server_error`（JSON）にする。

## authenticateIntrospectionClient <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップ。今までの `[authenticate-client]` のブロックと同じ順に、資格情報を取り出し、クライアントを探し、認証方式と資格情報を確かめ、パブリッククライアントを拒む。
クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探す。どちらも `db/` の登録済みのクライアント（`registeredClients`）に機能のフックが手を加えたもので、同じクライアントを返す。`verifyPresentedClientCredential()` には、`assembledDependencies` の代わりに依存を渡す。

## describeIntrospectedToken <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/build-response.ts#describeIntrospectedToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップ。今までの `[build-response]` のブロックと同じく、有効なトークンにはその内容を、そうでなければ `{ active: false }` だけを返す。鍵に束縛したアクセストークンには、今までどおり `withTokenBinding()` で `cnf` と `token_type` を足す。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `isFormUrlEncoded(request)` と同じ比べ方を、マッパーが取り出した `Content-Type` の値に対してする。`http.ts` の関数は、認可エンドポイントを共有のステップに移したときに、使う Route Handler が無くなったので消した。

## parseIntrospectionRequest <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/parse-request.ts#parseIntrospectionRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップ。今までの `[parse-request]` のブロックと同じく、`Content-Type` がフォームの形式でなければ 400 の `invalid_request` にする。応答を返す代わりに `IntrospectionEndpointError` を投げ、`[respond-error]` のブロックに返させる。ボディを読めなかったとき（`null`）は投げて、500 の `server_error` にする。同じパラメーターを繰り返したときに最後の値を使うのは、今までの `Object.fromEntries()` と同じである。

## resolveIntrospectedToken <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/resolve-token.ts#resolveIntrospectedToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップ。今までの `[resolve-token]` のブロックと同じ順に、`token` と呼び出し元の認証を確かめ、`token_type_hint` の順でトークンを探す。
リゾルバは、ルートのモジュール変数（`createIntrospectionResolvers(stores)`）の代わりに、introspection の機能の `context` のフックが依存に足したもの（`introspectionAccessTokenResolver`、`introspectionRefreshTokenResolver`）を読む。フックは同じ `stores` からリゾルバを作る。

## respondIntrospectionError <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/respond-error.ts#respondIntrospectionError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップ。今までの `[respond-error]` のブロックと同じく、`TokenError` と `IntrospectionError` はそのステータス、`error`、`error_description`、`WWW-Authenticate` で、ほかの値は 500 の `server_error` で、キャッシュさせない応答の記述にする。`parseIntrospectionRequest()` が投げる `IntrospectionEndpointError` は、そのレスポンス（400 の `invalid_request`）をそのまま返す。

## respondIntrospection <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/respond.ts#respondIntrospection -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono と同じ内容の共有のステップ。今までの `noStoreJson()` と同じく、`Cache-Control: no-store` と `Pragma: no-cache` を付けた応答の記述を返す（JSON のボディが無ければ空のオブジェクトにし、署名付きの JWT は `text` のまま返す）。レスポンスにするのは `POST` の `toResponse()` である。

## introspectionJwtRequestOf <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/request.ts#introspectionJwtRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
Hono の `features/jwt-introspection-response/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。jwt-introspection-response の機能のステップが読む `Accept` ヘッダーの値を取り出す。今までの `respond.ts` は、`Request` を受け取って自分で `Accept` を読んでいた。この機能を外すと、CLI はブロックと一緒にこのファイルの import も消す。

## signIntrospectionResponse <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/steps/sign-response.ts#signIntrospectionResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:introspection -->
消した `features/jwt-introspection-response/respond.ts` の `respondIntrospectionJwt()` の代わりの、Hono と同じ内容の共有のステップ。`request`、`provider.ts` の `config`、`[load-signing-keys]` のブロックの鍵の代わりに、依存（`config`、`signingKeys`）とマッパーが取り出した `Accept` の値を受け取る。依存の `signingKeys` は、今までと同じ汎用の鍵の集合（`loadSigningKeys()` の `general`）である。
JWT にする内容、呼び出し元に見せる範囲、RS256 の鍵を選ぶこと、応答のヘッダー（メディアタイプとキャッシュさせないヘッダー）は変わらない。

## POST <!-- nextjs:app/(introspection)/introspect/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `introspect()` の呼び出し: 引数 `deps` を足した / `toResponse()` の呼び出し を足した / `withCors()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、署名鍵を読み込めなければ、今までの `[load-signing-keys]` のブロックと同じ 503（`signingKeysUnavailable()`）で応答する。読み込めれば `introspect()` を呼び、返った応答の記述を `toResponse()` でレスポンスにする。どちらにも、今までどおり `clientCors` のヘッダーを付ける。どの応答にも付けるヘッダーは無いので、トークンエンドポイントと違い `responseHeaders` は用意しない。

## revoke <!-- hono:oidc-provider/features/revocation/endpoints/revocation/pipeline.ts#revoke -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:revocation -->
失効エンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。
ルートは `dependenciesOf()` と `c.req.raw` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。どの応答にも付けるヘッダーは無いので、`responseHeaders` は持たない。
ブロックの並び、マーカー、ステップが投げたら `respondRevocationError()` で応答する形は変えない。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

<!-- 関連するテスト（8）: should revoke a refresh token with the access tokens of its grant and answer 200 with an empty body / should answer 200 for a token the provider never issued / should let a public client revoke its own token with its client_id / should answer 400 invalid_grant for a token issued to another client / should answer 401 invalid_client with a Basic challenge for a wrong client_secret / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider / should authenticate a client assertion at the revocation endpoint。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 失効の応答（ステータス、空のボディ、エラーのボディ、`WWW-Authenticate`、no-store）は変わらないので、アプリを通す既存のテストは移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数に合わせて直し、マッパーのテスト（request.test.ts）と `noStore()` のテスト（response.test.ts）を足した。

## revocationRequestOf <!-- hono:oidc-provider/features/revocation/endpoints/revocation/request.ts#revocationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:revocation -->
失効リクエストから、ステップが読む値（`Content-Type`、`Authorization`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読み、`Content-Type` を確かめる前に読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parseRevocationRequest()` が 500 の `server_error` にする。
投げずに生の値を返し、確かめるのはステップに任せる。

## parseRevocationRequest <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/parse-request.ts#parseRevocationRequest -->

<!-- 自動要約: 宣言を `parseRevocationRequest(c)` から `parseRevocationRequest(input)` に変えた / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: 式を書き換えた / `isFormUrlEncoded()` の呼び出し: 引数の 式を書き換えた / 条件 `input.body === null` を足した（失敗で抜ける） / 処理 `const params = Object.fromEntries(new URLSearchPa…`: 引数の 式を書き換えた / `return { params, authorization }`: `: input.authorization ?? ''` を足した -->
<!-- 届く先: hono:revocation -->
リクエストコンテキストを受け取らず、マッパー（`revocationRequestOf()`）が取り出した値を受け取る同期の関数にする。
`Content-Type` を最初に確かめる順は変えない。ボディを読めなかったとき（`null`）は、移す前に `c.req.text()` が投げたときと同じく、投げて 500 の `server_error` にする。
ボディの解析（繰り返したパラメーターは最後の値）は変えない。値を文字列にし直す処理は、`URLSearchParams` の値がもともと文字列なので除いた。

## resolveRevocationTokenTarget <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/resolve-token.ts#resolveRevocationTokenTarget -->

<!-- 自動要約: 宣言を `resolveRevocationTokenTarget(c, params, authenticatedClientId)` から `resolveRevocationTokenTarget(deps, params, authenticatedClientId)` に変えた / 処理 `const resolvers = deps.revocationResolvers`: 式を書き換えた -->
<!-- 届く先: hono:revocation -->
リクエストコンテキストではなく、使う依存（`revocationResolvers`）だけを受け取る。revocation の機能が依存に足すリゾルバで、今まで `c.get()` で読んでいたものと同じである。
`token` と呼び出し元の確認、`token_type_hint` で探す順は変えない。

## respondRevocationError <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/respond-error.ts#respondRevocationError -->

<!-- 自動要約: 宣言を `respondRevocationError(c, error)` から `respondRevocationError(error)` に変えた / `return noStore(error.response)`: `c.json()` を `noStore()` に置き換えた / `return noStore(error.response)`: 引数 `error.response` を足した / `return noStore(error.response)`: 引数 `error.response.body` を消した / `return noStore(error.response)`: 引数 `error.response.status` を消した / `noStore()` の呼び出し を足した（2 箇所） -->
<!-- 届く先: hono:revocation -->
フレームワークのレスポンスを作らず、OAuth のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、`WWW-Authenticate` と、キャッシュさせないヘッダーは変えない。`RevocationEndpointError` が指定したヘッダーを、キャッシュさせないヘッダーより優先することも変えない。

## respondRevocation <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/respond.ts#respondRevocation -->

<!-- 自動要約: 宣言を `respondRevocation(c)` から `respondRevocation()` に変えた / `return noStore({ status })`: `c.body()` を `noStore()` に置き換えた / `return noStore({ status })`: 引数 `{ status: 200 }` を足した / `return noStore({ status })`: 引数 `null` を消した / `return noStore({ status })`: 引数 `200` を消した / `noStore()` の呼び出し を足した -->
<!-- 届く先: hono:revocation -->
フレームワークのレスポンスを作らず、ボディの無い 200 に `noStore()` でキャッシュさせないヘッダーを付けた記述を返す。
レスポンスにするのは縁の `sendResponse()` で、ボディの無い記述は今までと同じ空のボディの 200 になる。CORS のミドルウェアが付けたヘッダーも残る。

## revokeToken <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.ts#revokeToken -->

<!-- 自動要約: 宣言を `revokeToken(c, token, resolved, authenticatedClientId)` から `revokeToken(deps, token, resolved, authenticatedClientId)` に変えた / 処理 `const resolvers = deps.revocationResolvers`: 式を書き換えた -->
<!-- 届く先: hono:revocation -->
リクエストコンテキストではなく、使う依存（`revocationResolvers`）だけを受け取る。
ほかのクライアントのトークンを拒むこと、見つからないトークンでは何もしないこと、リフレッシュトークンを失効させたら同じグラントのアクセストークンも失効させることは変えない。

## authenticateRevocationClient <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient -->

<!-- 自動要約: 宣言を `authenticateRevocationClient(c, params, authorization)` から `authenticateRevocationClient(deps, params, authorization)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:revocation -->
リクエストコンテキストではなく、使う依存（クライアントの認証の依存と `tokenClientResolver`）だけを受け取り、共有の `verifyPresentedClientCredential()` にそのまま渡す。
前の変更で `dependenciesOf(c)` で渡していた、移行の形を終える。クライアントを認証する内容と順序、パブリッククライアントを `client_id` だけで通すことは変えない。

## noStore <!-- hono:oidc-provider/features/revocation/endpoints/revocation/response.ts#noStore -->

<!-- 自動要約: 宣言を `noStore(c)` から `noStore(response)` に変えた / `return { ...response, headers }` を足した / 処理 `c.header('Cache-Control', 'no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / 処理 `終わり` を消した / JSDoc を変えた -->
<!-- 届く先: hono:revocation -->
リクエストコンテキストにヘッダーを設定せず、応答の記述に `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。
レスポンスが指定したヘッダーを同じ名前なら優先するのは、今まで `noStore(c)` の後に `c.header()` でヘッダーを設定していた順と同じである。
デバイス認可とバックチャネル認証（CIBA）のエンドポイントの `noStore()` も同じ形にした。

## revoke <!-- nextjs:app/(revocation)/revoke/route.ts#revoke -->

<!-- 自動要約: 宣言を `revoke(request)` から `revoke(deps, request)` に変えた / ステップ「失効リクエストを解析する」 を足した / ステップ「クライアントを認証する」 を足した / ステップ「提示されたトークンを取得する」 を足した / ステップ「トークンと同じグラントのトークンを失効させる」 を足した / ステップ「空のボディの 200 で応答する」 を足した -->
<!-- 届く先: nextjs:revocation -->
失効エンドポイントの処理を、Hono のパイプラインと同じ marker と並びで共有のステップを呼ぶブロックに分けた関数。今までの Next.js の失効エンドポイントには marker が無く、クライアントの認証からトークンの失効までを一つの関数の中に続けて書いていた。依存とリクエストを受け取り、応答の記述を返す。リクエストの値はマッパー（`revocationRequestOf()`）で取り出してステップに渡し、ブロックの間の値は戻り値で受け渡す。ステップが投げたエラーは `[respond-error]` のブロックが OAuth のエラーレスポンスにする。
ブロックの並びは新しい `endpoint.ts` に書き、レイヤーの lint が Hono の失効エンドポイントと同じ並びであることを確かめる。
今まで `try` の外にあった `Content-Type` の確認とボディの読み取りも、`[parse-request]` のブロックとして `try` の中に入る。ボディを読めないリクエストは、Next.js の既定の 500 ではなく、キャッシュさせない 500 の `server_error`（JSON）になる。
根から届く core の関数は、Hono の失効エンドポイントと同じになる。

## revocationRequestOf <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/request.ts#revocationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono の `features/revocation/endpoints/revocation/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`revoke()` が受け取った `Request` から、ステップが読む `Content-Type`、`Authorization` とボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。
今までの処理は `Content-Type` を確かめてからボディを読んだが、これからは確かめる前に読む。応答は変わらない。
今までの処理はボディを読めないと `revoke()` の外まで投げ、Next.js の既定の 500 になっていた。これからは `parseRevocationRequest()` が、Hono と同じキャッシュさせない 500 の `server_error`（JSON）にする。

## noStore <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/response.ts#noStore -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のファイルにある関数。応答の記述に `Cache-Control: no-store` と `Pragma: no-cache` を足し、レスポンスが指定したヘッダーを同じ名前なら優先する。今までの処理は、成功の `Response` と `oauthError()`（`noStoreJson()`）に、同じ二つのヘッダーを付けていた。

## authenticateRevocationClient <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップ。今までの処理と同じ順に、資格情報を取り出し、クライアントを探し、認証方式と資格情報を確かめる。パブリッククライアントは `client_id` だけで通る。
クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探す。どちらも `db/` の登録済みのクライアント（`registeredClients`）に機能のフックが手を加えたもので、同じクライアントを返す。`verifyPresentedClientCredential()` には、`assembledDependencies` の代わりに依存を渡す。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `isFormUrlEncoded(request)` と同じ比べ方を、マッパーが取り出した `Content-Type` の値に対してする。`http.ts` の関数は、認可エンドポイントを共有のステップに移したときに、使う Route Handler が無くなったので消した。

## parseRevocationRequest <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/parse-request.ts#parseRevocationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップ。今までの処理と同じく、`Content-Type` がフォームの形式でなければ 400 の `invalid_request` にする。応答を返す代わりに `RevocationEndpointError` を投げ、`[respond-error]` のブロックに返させる。ボディを読めなかったとき（`null`）は投げて、500 の `server_error` にする。同じパラメーターを繰り返したときに最後の値を使うのは、今までの `Object.fromEntries()` と同じである。

## resolveRevocationTokenTarget <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/resolve-token.ts#resolveRevocationTokenTarget -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップ。今までの処理と同じ順に、`token` と呼び出し元のクライアントを確かめ、`token_type_hint` の順でトークンを探す。
リゾルバは、ルートのモジュール変数（`createRevocationResolvers(stores)`）の代わりに、revocation の機能の `context` のフックが依存に足したもの（`revocationResolvers`）を読む。フックは同じ `stores` からリゾルバを作る。

## respondRevocationError <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/respond-error.ts#respondRevocationError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップ。今までの `catch` の処理と同じく、`TokenError` と `RevocationError` はそのステータス、`error`、`error_description`、`WWW-Authenticate` で、ほかの値は 500 の `server_error` で、キャッシュさせない応答の記述にする。`parseRevocationRequest()` が投げる `RevocationEndpointError` は、そのレスポンス（400 の `invalid_request`）をそのまま返す。

## respondRevocation <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/respond.ts#respondRevocation -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップ。今までの処理と同じく、ボディの無い 200 に `Cache-Control: no-store` と `Pragma: no-cache` を付けた応答の記述を返す。レスポンスにするのは `POST` の `toResponse()` である。

## revokeToken <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.ts#revokeToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:revocation -->
Hono と同じ内容の共有のステップ。今までの処理と同じく、トークンが見つからなければ何もせず、ほかのクライアントのトークンを `invalid_grant` で拒み、トークンを失効させ、リフレッシュトークンなら同じグラントのアクセストークンも失効させる。リゾルバは依存（`revocationResolvers`）から読む。

## POST <!-- nextjs:app/(revocation)/revoke/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `revoke()` の呼び出し: 引数 `deps` を足した / `toResponse()` の呼び出し を足した / `withCors()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`revoke()` が返した応答の記述を `toResponse()` でレスポンスにして、今までどおり `clientCors` のヘッダーを付ける。
署名鍵を読み込めないときは、503 の `server_error`（`signingKeysUnavailable()`）で応答するようになる。今までの失効エンドポイントは、鍵を読まずに応答していた。鍵を使わないエンドポイントも止めるのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## parEndpointRejectionOf <!-- hono:oidc-provider/features/dpop/error-responses.ts#parEndpointRejectionOf -->

<!-- 自動要約: 宣言を `parEndpointRejectionOf(c, error)` から `parEndpointRejectionOf(error)` に変えた / `return { status, body, headers }`: 式を書き換えた / 処理 `c.header('Cache-Control', 'no-cache, no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / JSDoc を変えた -->
<!-- 届く先: hono:par -->
PAR エンドポイントのブロックが応答の記述を返すようになったので、DPoP の検査の失敗も、コンテキストでレスポンスを組み立てず、キャッシュさせない 400 の記述にして返す。
ヘッダーとボディとステータスは変えない。記述をレスポンスにするのは縁の `sendResponse()` なので、CORS のミドルウェアが付けたヘッダーと、`responseHeaders` に入った `DPoP-Nonce` も今までどおり付く。
DPoP の機能は PAR の機能なしでも生成されるので、PAR の機能の `ParEndpointResponse` ではなく、共通の `EndpointResponse` を返す。

## bindPushedDpopKey <!-- hono:oidc-provider/features/dpop/steps/bind-pushed-dpop-key.ts#bindPushedDpopKey -->

<!-- 自動要約: 宣言を `bindPushedDpopKey(c, pushedParams)` から `bindPushedDpopKey(deps, input, pushedParams, dpopNonceCheckedAt)` に変えた / `readDpopProofHeader()` の呼び出し: 引数の 式を書き換えた / `verifyDpopRequestProof()` の呼び出し: 引数 `deps` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: input.method, path: '/par', n…` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `c` を消した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: c.req.method, path: '/par', n…` を消した -->
<!-- 届く先: hono:par -->
リクエストコンテキストではなく、使う依存（`DpopProofDependencies`）と、マッパー（`dpopProofOf()`）が取り出した HTTP メソッドと `DPoP` ヘッダーを受け取る。トークンエンドポイントの `verifyDpopTokenRequest()` と同じ形である。
`nonce` を確かめる時刻は、前のブロック（`requirePushedDpopNonce()`）が返した `dpopNonceCheckedAt` を引数で受け取る。リクエストコンテキストを通して値を持ち回る `c.set('dpopNonceCheckedAt', …)` と `dpopNonceCheckedAtOf()` が要らなくなる。
拒否するときの `dpopRejection` は応答の記述になる。検査の順序、受け付ける DPoP proof、拒否するときの `error` は変えない。

## pushAuthorizationRequest <!-- hono:oidc-provider/features/par/endpoints/par/pipeline.ts#pushAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:par -->
PAR エンドポイントのブロックを、依存とリクエストと `responseHeaders` を受け取り応答の記述を返す関数に移す。
ルートは `responseHeaders` を用意して `dependenciesOf()` と `c.req.raw` と一緒に渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。dpop の機能の `DPoP-Nonce` は、ブロックが `responseHeaders` に入れ、縁がどのレスポンスにも付ける。
ブロックの並び、マーカー、dpop の二つのブロックが拒否したら早く返す形、ステップが投げたら `respondParError()` で応答する形は変えない。
署名を一行に書くのは、dpop の機能なしで生成したときに、CLI が読まれなくなった `responseHeaders` を `_responseHeaders` にするためである（CLI の `markUnreadParameters()` は一行の署名だけを読む。トークンエンドポイントと同じ）。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

<!-- 関連するテスト（40）: should store the pushed request with the key of the DPoP proof as its dpop_jkt / should bind the code issued for the request_uri to the key of the DPoP proof of the pushed request / should accept a pushed dpop_jkt of the key of the DPoP proof / should replace an empty pushed dpop_jkt with the key of the DPoP proof / should reject a pushed dpop_jkt of another key than the DPoP proof, and store nothing / should reject a DPoP proof made for another endpoint, and store nothing / should reject a pushed request with two DPoP headers / should reject a pushed dpop_jkt that is not a thumbprint, and store nothing / should reject a pushed dpop_jkt that is not a thumbprint before it checks the DPoP proof, and remember no jti / should remember no jti of a good proof sent with a pushed request that fails client authentication ほか 30。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: PAR の応答（ステータス、ボディ、`WWW-Authenticate`、`DPoP-Nonce`、no-cache）は変わらないので、アプリを通す既存のテストは移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数と記述に合わせて直し、マッパーのテスト（request.test.ts）と、dpop の二つのブロックと `parEndpointRejectionOf()` を直接呼ぶテストを足した。

## pushedAuthorizationRequestOf <!-- hono:oidc-provider/features/par/endpoints/par/request.ts#pushedAuthorizationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:par -->
プッシュされた認可リクエストから、ステップが読む値（`Content-Type`、`Authorization`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読み、`Content-Type` を確かめる前に読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parsePushedAuthorizationRequest()` が 500 の `server_error` にする。
投げずに生の値を返し、確かめるのはステップに任せる。

## authenticatePushingClient <!-- hono:oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient -->

<!-- 自動要約: 宣言を `authenticatePushingClient(c, params, authorization)` から `authenticatePushingClient(deps, params, authorization)` に変えた / 処理 `const clientResolver = deps.clientResolver`: 式を書き換えた / `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:par -->
リクエストコンテキストではなく、使う依存（クライアントの認証の依存と `clientResolver`）だけを受け取り、共有の `verifyPresentedClientCredential()` にそのまま渡す。
前の変更で `dependenciesOf(c)` で渡していた、移行の形を終える。`clientResolver` は、今まで `c.get()` で読んでいたものと同じ、依存の値である。
禁止したパラメータを拒否する順序、クライアントを認証する内容、クライアントアサーションを除いて `client_id` を置き換えることは変えない。

## parsePushedAuthorizationRequest <!-- hono:oidc-provider/features/par/endpoints/par/steps/parse-request.ts#parsePushedAuthorizationRequest -->

<!-- 自動要約: 宣言を `parsePushedAuthorizationRequest(c)` から `parsePushedAuthorizationRequest(input)` に変えた / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `input.` を足した / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `?? ''` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `input.` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `?? ''` を足した / 条件 `input.body === null` を足した（失敗で抜ける） -->
<!-- 届く先: hono:par -->
リクエストコンテキストを受け取らず、マッパー（`pushedAuthorizationRequestOf()`）が取り出した値を受け取る同期の関数にする。
`Content-Type` を最初に確かめる順と、繰り返したパラメータを名前を出して拒否することは変えない。
ボディを読めなかったとき（`null`）は、移す前に `c.req.text()` が投げたときと同じく、投げて 500 の `server_error` にする。

## respondParError <!-- hono:oidc-provider/features/par/endpoints/par/steps/respond-error.ts#respondParError -->

<!-- 自動要約: 宣言を `respondParError(c, error)` から `respondParError(error)` に変えた / `return respondPar(error.response)`: 引数 `c` を消した / `respondPar()` の呼び出し: 引数 `c` を消した（3 箇所） / `return respondPar({ status, body, headers })`: 引数 `c` を消した / `return respondPar({ status, body })`: 引数 `c` を消した / JSDoc を変えた -->
<!-- 届く先: hono:par -->
フレームワークのレスポンスを作らず、JSON のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、`WWW-Authenticate` と、キャッシュさせないヘッダーは変えない。

## respondPar <!-- hono:oidc-provider/features/par/endpoints/par/steps/respond.ts#respondPar -->

<!-- 自動要約: 宣言を `respondPar(c, response)` から `respondPar(response)` に変えた / `return { ...response, headers }`: 式を書き換えた / 処理 `c.header('Cache-Control', 'no-cache, no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / 繰り返し `for (const [name, value] of Object.entries(respon…` を消した / JSDoc を変えた -->
<!-- 届く先: hono:par -->
フレームワークのレスポンスを作らず、受け取った記述に `Cache-Control: no-cache, no-store` と `Pragma: no-cache` を足して返す。
ステップが指定したヘッダーを同じ名前なら優先するのは、今まで二つのヘッダーの後に `c.header()` で設定していた順と同じである。
レスポンスにするのは縁の `sendResponse()` で、CORS のミドルウェアが付けたヘッダーも残る。

## storePushedRequest <!-- hono:oidc-provider/features/par/endpoints/par/steps/store-request.ts#storePushedRequest -->

<!-- 自動要約: 宣言を `storePushedRequest(c, clientId, pushedParams)` から `storePushedRequest(deps, clientId, pushedParams)` に変えた / `createPushedAuthorizationRecord()` の呼び出し: 引数の `deps.` を足した / 処理 `const parStore = c.get('parStore')` を消した -->
<!-- 届く先: hono:par -->
リクエストコンテキストではなく、使う依存（`parStore`）だけを受け取る。par の機能が依存に足すストアで、今まで `c.get()` で読んでいたものと同じである。
保存する内容、`request_uri` の作り方、有効期間、201 の記述は変えない。

## validatePushedRequest <!-- hono:oidc-provider/features/par/endpoints/par/steps/validate-request.ts#validatePushedRequest -->

<!-- 自動要約: 宣言を `validatePushedRequest(c, pushedParams)` から `validatePushedRequest(deps, pushedParams)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / `await validatePushedAuthorizationParams()` の呼び出し: 引数の `deps.` を足した / 処理 `const config = c.get('config')` を消した -->
<!-- 届く先: hono:par -->
リクエストコンテキストではなく、使う依存（`clientResolver` と `config`）だけを受け取る。
認可エンドポイントと同じ規則で検証すること、PKCE と `openid` の設定に従うことは変えない。

## requirePushedDpopNonce <!-- hono:oidc-provider/features/dpop/steps/require-pushed-dpop-nonce.ts#requirePushedDpopNonce -->

<!-- 自動要約: 宣言を `requirePushedDpopNonce(c)` から `requirePushedDpopNonce(deps, input, responseHeaders)` に変えた / `authorizationServerNonceOf()` の呼び出し: 引数の 式を書き換えた / `return { dpopNonceCheckedAt }`: `dpopNonceCheckedAt: await requireDpopNo…` を足した / `requireDpopNonce()` の呼び出し を足した / `await requireDpopNonce()` の呼び出し を消した / `parEndpointRejectionOf()` の呼び出し: 引数 `c` を消した -->
<!-- 届く先: hono:par -->
リクエストコンテキストではなく、使う依存（`DpopNonceDependencies`）、マッパーが取り出した `DPoP` ヘッダー、ハンドラーが持つ `responseHeaders` を受け取る。トークンエンドポイントの `requireTokenDpopNonce()` と同じ形である。
次の nonce（`DPoP-Nonce`）は、コンテキストに写さず `responseHeaders` に入れたままにし、縁の `sendResponse()` がこの後のどのレスポンスにも付ける。拒否したレスポンスにも、500 の `server_error` にも付くことは今までと同じである。
`nonce` を受け付けた時刻はコンテキストに入れず、`dpopNonceCheckedAt` として返し、クライアントの認証の後のブロックに引数で渡す。
拒否するときの `dpopNonceRejection` は応答の記述になる。秘密が 32 バイトより短いときに nonce を作る前に投げる順序は変えない。

## pushAuthorizationRequest <!-- nextjs:app/(par)/par/route.ts#pushAuthorizationRequest -->

<!-- 自動要約: 宣言を `pushAuthorizationRequest(request)` から `pushAuthorizationRequest(deps, request, responseHeaders)` に変えた / ステップ「プッシュされた認可リクエストを解析する」 を足した / `requirePushedDpopNonce()` の呼び出し を `requirePushedDpopNonce()` の呼び出し に置き換えた / `dpopProofOf()` の呼び出し を足した（2 箇所） / `rejectForbiddenParParams()` の呼び出し を `authenticatePushingClient()` の呼び出し に置き換えた / `resolveParClient()` の呼び出し を消した -->
<!-- 届く先: nextjs:par -->
PAR エンドポイントのブロックを、Hono のパイプラインと同じ並びとマーカーで、共有のステップを呼ぶ形にした。依存とリクエストと `responseHeaders` を受け取り、応答の記述を返す。リクエストの値はマッパー（`pushedAuthorizationRequestOf()` と dpop の機能の `dpopProofOf()`）で取り出してステップに渡し、ブロックの間の値は戻り値で受け渡す。
今まで `try` の外にあった `Content-Type` の確認、ボディの読み取り、繰り返したパラメータの確認も、`[parse-request]` のブロックとして `try` の中に入る。ボディを読めないリクエストは、Next.js の既定の 500 ではなく、キャッシュさせない 500 の `server_error`（JSON）になる。ほかの応答（ステータス、ボディ、`WWW-Authenticate`、`DPoP-Nonce`、no-cache）は変わらない。
dpop の機能の nonce を受け付けた時刻は、`Request` に結びつけた `WeakMap` で持ち回らず、前のブロックが返した `dpopNonceCheckedAt` を後のブロックに引数で渡す。
署名を一行に書くのは、dpop の機能なしで生成したときに、CLI が読まれなくなった `responseHeaders` を `_responseHeaders` にするためである（CLI の `markUnreadParameters()` は一行の署名だけを読む）。
根から届く core の関数は、Hono の PAR エンドポイントと同じになる。

## parEndpointRejectionOf <!-- nextjs:app/_oidc-provider/features/dpop/error-responses.ts#parEndpointRejectionOf -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `return { status, body, headers }`: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のファイルにした（import の拡張子だけが違う）。DPoP の検査の失敗を、`Response` ではなく、キャッシュさせない 400 の応答の記述にして返す。ヘッダー、ボディ、ステータスは変わらない。
記述をレスポンスにするのは Route Handler の `toResponse()` なので、`clientCors` のヘッダーと、ブロックが `responseHeaders` に入れた `DPoP-Nonce` も今までどおり付く。
DPoP の機能は PAR の機能なしでも生成されるので、PAR の機能の `ParEndpointResponse` ではなく、共通の `EndpointResponse` を返す。

## bindPushedDpopKey <!-- nextjs:app/_oidc-provider/features/dpop/steps/bind-pushed-dpop-key.ts#bindPushedDpopKey -->

<!-- 自動要約: app/_oidc-provider/features/dpop/par.ts から移した / 宣言を `bindPushedDpopKey(request, pushedParams)` から `bindPushedDpopKey(deps, input, pushedParams, dpopNonceCheckedAt)` に変えた / `readDpopProofHeader()` の呼び出し: 引数の 式を書き換えた / `verifyDpopRequestProof()` の呼び出し: 引数 `deps` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: input.method, path: '/par', n…` を足した / `verifyDpopRequestProof()` の呼び出し: 引数 `{ method: request.method, path: '/par',…` を消した -->
<!-- 届く先: nextjs:par -->
削除した `features/dpop/par.ts` から、Hono と同じ内容の共有のステップに移した。`Request` の代わりに、依存（`DpopProofDependencies`）と、マッパー（`dpopProofOf()`）が取り出したメソッドと `DPoP` ヘッダーを受け取る。
`nonce` を確かめる時刻は、`dpopNonceCheckedAtOf(request)` で `WeakMap` から読む代わりに、前のブロック（`requirePushedDpopNonce()`）が返した `dpopNonceCheckedAt` を引数で受け取る。
拒否するときの `dpopRejection` は応答の記述になる。検査の順序、受け付ける DPoP proof、拒否するときの `error` は変わらない。

## requirePushedDpopNonce <!-- nextjs:app/_oidc-provider/features/dpop/steps/require-pushed-dpop-nonce.ts#requirePushedDpopNonce -->

<!-- 自動要約: app/_oidc-provider/features/dpop/par.ts から移した / 宣言を `requirePushedDpopNonce(request)` から `requirePushedDpopNonce(deps, input, responseHeaders)` に変えた / `authorizationServerNonceOf()` の呼び出し: 引数の `deps.` を足した / `return {}`: `undefined` を `{}` に変えた / `return { dpopNonceCheckedAt }`: 式を書き換えた / `requireDpopNonce()` の呼び出し を足した -->
<!-- 届く先: nextjs:par -->
削除した `features/dpop/par.ts` から、Hono と同じ内容の共有のステップに移した。`Request` の代わりに、依存（`DpopNonceDependencies`）、マッパーが取り出した `DPoP` ヘッダー、`POST` が用意した `responseHeaders` を受け取り、共有の `requireDpopNonce()` を直接呼ぶ。
次の nonce（`DPoP-Nonce`）は、`setResponseHeader()` で `Request` に預ける代わりに `responseHeaders` に入れ、`toResponse()` がこの後のどの応答にも付ける。拒否した応答にも、500 の `server_error` にも付くことは今までと同じである。
`nonce` を受け付けた時刻は `WeakMap` に覚えず、`dpopNonceCheckedAt` として返す。拒否するときの `dpopNonceRejection` は応答の記述になる。

## pushedAuthorizationRequestOf <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/request.ts#pushedAuthorizationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono の `features/par/endpoints/par/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`pushAuthorizationRequest()` が受け取った `Request` から、ステップが読む `Content-Type`、`Authorization` とボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。
今までの処理は `Content-Type` を確かめてからボディを読んだが、これからは確かめる前に読む。応答は変わらない。
今までの処理はボディを読めないと `pushAuthorizationRequest()` の外まで投げ、Next.js の既定の 500 になっていた。これからは `parsePushedAuthorizationRequest()` が、Hono と同じキャッシュさせない 500 の `server_error`（JSON）にする。

## authenticatePushingClient <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップ。今までのブロックと同じ順に、禁止したパラメータ（`request_uri` と `request`）を拒否し、クライアントを探して、提示された資格情報を確かめる。クライアントアサーションを除き、`client_id` を認証したクライアントの ID にしたパラメータを返す。
クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `clientResolver` から探す。どちらも同じオブジェクトである。`verifyPresentedClientCredential()` には、`assembledDependencies` の代わりに依存を渡す。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `isFormUrlEncoded(request)` と同じ比べ方を、マッパーが取り出した `Content-Type` の値に対してする。`http.ts` の関数は、認可エンドポイントを共有のステップに移したときに、使う Route Handler が無くなったので消した。

## parsePushedAuthorizationRequest <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/parse-request.ts#parsePushedAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップ。今までの処理と同じく、`Content-Type` がフォームの形式でなければ 400 の `invalid_request` にし、同じ名前のパラメータが繰り返されていれば、最初に繰り返された名前を出して 400 の `invalid_request` にする。応答を返す代わりに `ParEndpointError` を投げ、`[respond-error]` のブロックに返させる。
ボディを読めなかったとき（`null`）は投げて、500 の `server_error` にする。

## respondParError <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/respond-error.ts#respondParError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップ。今までの `catch` の処理と同じく、`ParError` はそのステータス、`error`、`error_description`、`WWW-Authenticate` で、ほかの値は 500 の `server_error` で、キャッシュさせない応答の記述にする。`parsePushedAuthorizationRequest()` が投げる `ParEndpointError` は、その記述（400 の `invalid_request`）を返す。

## respondPar <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/respond.ts#respondPar -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップ。今までの `parJson()` と同じく、応答の記述に `Cache-Control: no-cache, no-store` と `Pragma: no-cache` を足して返す。レスポンスにするのは `POST` の `toResponse()` である。

## storePushedRequest <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/store-request.ts#storePushedRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップ。今までのブロックと同じく、新しい `request_uri` でパラメータを保存し、`request_uri` と `expires_in` を入れた 201 の記述を返す。有効期間は今までどおり `parConfig.expiresInSeconds` である。
ストアは、ルートが読み込んでいた `features/par/store.ts` の `parStore` の代わりに、par の機能の `context` が依存に足したもの（`parStore`）を読む。どちらも同じオブジェクトである。

## validatePushedRequest <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/validate-request.ts#validatePushedRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:par -->
Hono と同じ内容の共有のステップ。今までのブロックと同じく、認可エンドポイントと同じ規則でパラメータを検証し、PKCE と `openid` の設定に従う。クライアントのリゾルバと設定は、`provider.ts` のモジュール変数の代わりに依存から読む。どちらも同じオブジェクトである。

## withCors <!-- nextjs:app/_oidc-provider/http.ts#withCors -->

<!-- 自動要約: 処理 `responseHeadersByRequest.get(request)?.forEach((……` を消した / JSDoc を変えた -->
<!-- 届く先: nextjs:device-authorization, nextjs:backchannel-authentication -->
`setResponseHeader()` が `Request` に預けたヘッダーを足す処理を消し、`corsHeaders()` が作る CORS のヘッダーを付けるだけにした。ヘッダーを預けていたのはトークン、UserInfo、PAR の DPoP の nonce で、どれも `responseHeaders` に入れて `toResponse()` が付ける形に移った。PAR が最後の使い手だったので、`setResponseHeader()` と `WeakMap` も消した。
CORS のヘッダーの付け方は変わらない。

## POST <!-- nextjs:app/(par)/par/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / 処理 `const responseHeaders = {}` を足した / `pushAuthorizationRequest()` の呼び出し を足した / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `pushAuthorizationRequest()` の呼び出し を `toResponse()` の呼び出し に置き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`responseHeaders` を用意して `pushAuthorizationRequest()` に渡す。返った応答の記述を `toResponse()` でレスポンスにし、ブロックが `responseHeaders` に入れたヘッダー（dpop の機能の `DPoP-Nonce`）も付けて、今までどおり `clientCors` のヘッダーを付ける。
署名鍵を読み込めないときは、503 の `server_error`（`signingKeysUnavailable()`）で応答するようになる。今までの PAR エンドポイントは、鍵を読まずに応答していた。鍵を使わないエンドポイントも止めるのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## deviceAuthorization <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline.ts#deviceAuthorization -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:device-authorization -->
デバイス認可エンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。名前は、Next.js の Route Handler でブロックを持つ関数と同じにした。
ルートは `dependenciesOf()` と `c.req.raw` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。どの応答にも付けるヘッダーは無いので、`responseHeaders` は持たない。
ブロックの並び、マーカー、ステップが投げたら `respondDeviceAuthorizationError()` で応答する形は変えない。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

<!-- 関連するテスト（14）: should answer a registered device client with a device_code and user_code it can use / should answer a request without the openid scope with a device_code for that scope / should answer a request without the openid scope with 400 invalid_scope when requireOpenIdScope is set / should answer a wrong client secret with 401 invalid_client / should answer a client without the device_code grant with 400 unauthorized_client / should answer GET with 405 and Allow: POST / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider / should answer authorization_pending while the user has not decided / should refuse the verification steps without the browser binding cookie ほか 4。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: デバイス認可の応答（ステータス、ボディ、`WWW-Authenticate`、no-store）は変わらないので、アプリを通す既存のテストは移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数と記述に合わせて直し、マッパーのテスト（request.test.ts）と `noStore()` のテスト（response.test.ts）を足した。

## deviceAuthorizationRequestOf <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/request.ts#deviceAuthorizationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:device-authorization -->
デバイス認可リクエストから、ステップが読む値（`Content-Type`、`Authorization`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読み、`Content-Type` を確かめる前に読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parseDeviceAuthorizationRequest()` が 500 の `server_error` にする。
投げずに生の値を返し、確かめるのはステップに任せる。

## noStore <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/response.ts#noStore -->

<!-- 自動要約: 宣言を `noStore(c)` から `noStore(response)` に変えた / `return { ...response, headers }` を足した / 処理 `c.header('Cache-Control', 'no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / 処理 `終わり` を消した / JSDoc を変えた -->
<!-- 届く先: hono:device-authorization -->
リクエストコンテキストにヘッダーを設定せず、応答の記述に `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。失効エンドポイントの `noStore()` と同じ形である。
レスポンスが指定したヘッダーを同じ名前なら優先するのは、今まで `noStore(c)` の後に `c.header()` でヘッダーを設定していた順と同じである。

## issueDeviceCodes <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/issue-device-code.ts#issueDeviceCodes -->

<!-- 自動要約: 宣言を `issueDeviceCodes(c, client, scope)` から `issueDeviceCodes(deps, client, scope)` に変えた / 処理 `const deviceStore = deps.deviceAuthorizationStore`: 式を書き換えた -->
<!-- 届く先: hono:device-authorization -->
リクエストコンテキストではなく、使う依存（`deviceAuthorizationStore`）だけを受け取る。device-authorization-grant の機能が依存に足すストアで、今まで `c.get()` で読んでいたものと同じである。
コードの作り方、有効期間、ポーリングの間隔、保存するレコードは変えない。

## parseDeviceAuthorizationRequest <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request.ts#parseDeviceAuthorizationRequest -->

<!-- 自動要約: 宣言を `parseDeviceAuthorizationRequest(c)` から `parseDeviceAuthorizationRequest(input)` に変えた / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `input.` を足した / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `?? ''` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `input.` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `?? ''` を足した / 条件 `input.body === null` を足した（失敗で抜ける） -->
<!-- 届く先: hono:device-authorization -->
リクエストコンテキストを受け取らず、マッパー（`deviceAuthorizationRequestOf()`）が取り出した値を受け取る同期の関数にする。
`Content-Type` を最初に確かめる順と、繰り返したパラメータを名前を出して拒否することは変えない。
ボディを読めなかったとき（`null`）は、移す前に `c.req.text()` が投げたときと同じく、投げて 500 の `server_error` にする。

## respondDeviceAuthorizationError <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond-error.ts#respondDeviceAuthorizationError -->

<!-- 自動要約: 宣言を `respondDeviceAuthorizationError(c, error)` から `respondDeviceAuthorizationError(error)` に変えた / `return noStore(error.response)`: `c.json()` を `noStore()` に置き換えた / `return noStore(error.response)`: 引数 `error.response` を足した / `return noStore(error.response)`: 引数 `error.response.body` を消した / `return noStore(error.response)`: 引数 `error.response.status` を消した / `noStore()` の呼び出し を足した（2 箇所） -->
<!-- 届く先: hono:device-authorization -->
フレームワークのレスポンスを作らず、OAuth のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、`WWW-Authenticate` と、キャッシュさせないヘッダーは変えない。`DeviceAuthorizationEndpointError` が指定したヘッダーを、キャッシュさせないヘッダーより優先することも変えない。

## respondDeviceAuthorization <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond.ts#respondDeviceAuthorization -->

<!-- 自動要約: 宣言を `respondDeviceAuthorization(c, record)` から `respondDeviceAuthorization(deps, record)` に変えた / `return noStore({ status, body })`: `c.json()` を `noStore()` に置き換えた / `return noStore({ status, body })`: 引数の 式を書き換えた / `buildDeviceAuthorizationResponse()` の呼び出し: 引数の `deps.` を足した / `noStore()` の呼び出し を足した / 処理 `const config = c.get('config')` を消した -->
<!-- 届く先: hono:device-authorization -->
フレームワークのレスポンスを作らず、デバイス認可レスポンスを、キャッシュさせないヘッダーを付けた 200 の記述として返す。
`verification_uri` を作る発行者の URL は、リクエストコンテキストの代わりに依存の設定（`config.issuer`）から読む。今まで `c.get('config')` で読んでいたものと同じ設定である。
ボディの内容は変えない。

## validateDeviceAuthorizationRequest <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request.ts#validateDeviceAuthorizationRequest -->

<!-- 自動要約: 宣言を `validateDeviceAuthorizationRequest(c, params, client)` から `validateDeviceAuthorizationRequest(deps, params, client)` に変えた / 処理 `const config = deps.config`: 式を書き換えた -->
<!-- 届く先: hono:device-authorization -->
リクエストコンテキストではなく、使う依存（`config`）だけを受け取る。
グラントの登録、`scope`、クライアントに登録したスコープ、`offline_access`、OP が宣言したスコープを確かめる順と内容は変えない。

## authenticateDeviceClient <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient -->

<!-- 自動要約: 宣言を `authenticateDeviceClient(c, params, authorization)` から `authenticateDeviceClient(deps, params, authorization)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:device-authorization -->
リクエストコンテキストではなく、使う依存（クライアントの認証の依存と `tokenClientResolver`）だけを受け取り、共有の `verifyPresentedClientCredential()` にそのまま渡す。
前の変更で `dependenciesOf(c)` で渡していた、移行の形を終える。`tokenClientResolver` は、今まで `c.get()` で読んでいたものと同じ、依存の値である。
クライアントを認証する内容と順序は変えない。

## deviceAuthorization <!-- nextjs:app/(device-authorization-grant)/device_authorization/route.ts#deviceAuthorization -->

<!-- 自動要約: 宣言を `deviceAuthorization(request)` から `deviceAuthorization(deps, request)` に変えた / ステップ「デバイス認可リクエストを解析する」 を足した / ステップ「クライアントを認証する」 を足した / ステップ「登録済みのグラントとスコープを検証する」 を足した / ステップ「device_code と user_code を発行する」 を足した / ステップ「デバイス認可レスポンスで応答する（no-store）」 を足した -->
<!-- 届く先: nextjs:device-authorization -->
デバイス認可エンドポイントのブロックを、Hono のパイプラインと同じ並びとマーカーで、共有のステップを呼ぶ形にした。依存とリクエストを受け取り、応答の記述を返す。リクエストの値はマッパー（`deviceAuthorizationRequestOf()`）で取り出してステップに渡し、ブロックの間の値は戻り値で受け渡す。
今まで `try` の外にあった `Content-Type` の確認、ボディの読み取り、繰り返したパラメータの確認も、`[parse-request]` のブロックとして `try` の中に入る。ボディを読めないリクエストは、Next.js の既定の 500 ではなく、キャッシュさせない 500 の `server_error`（JSON）になる。ほかの応答（ステータス、ボディ、`WWW-Authenticate`、no-store）は変わらない。
根から届く core の関数は、Hono のデバイス認可エンドポイントと同じになる。

## deviceAuthorizationRequestOf <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/request.ts#deviceAuthorizationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono の `features/device-authorization-grant/endpoints/device-authorization/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`deviceAuthorization()` が受け取った `Request` から、ステップが読む `Content-Type`、`Authorization` とボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。
今までの処理は `Content-Type` を確かめてからボディを読んだが、これからは確かめる前に読む。応答は変わらない。
今までの処理はボディを読めないと `deviceAuthorization()` の外まで投げ、Next.js の既定の 500 になっていた。これからは `parseDeviceAuthorizationRequest()` が、Hono と同じキャッシュさせない 500 の `server_error`（JSON）にする。

## noStore <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/response.ts#noStore -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のファイルにある関数。応答の記述に、今までの `noStoreJson()` と `oauthError()` が付けていた `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。
今までの `oauthError()` はキャッシュのヘッダーを渡されたヘッダーの後に設定したが、`noStore()` は記述のヘッダーを優先する。このエンドポイントの応答にキャッシュのヘッダーを指定するものはないので、付くヘッダーは変わらない。

## authenticateDeviceClient <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップ。今までのブロックと同じ core の関数を同じ順に呼び、提示された資格情報を取り出し、クライアントを探して、認証の方式と資格情報を確かめる。
クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探す。どちらも登録済みのクライアントを dynamic-client-registration の機能のフックで包んだもので、同じクライアントを返す。`verifyPresentedClientCredential()` には、`assembledDependencies` の代わりに依存を渡す。

## issueDeviceCodes <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/issue-device-code.ts#issueDeviceCodes -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップ。今までのブロックと同じく、`device_code` と `user_code` を作って保留中のレコードを保存する。有効期間とポーリングの間隔は、今までどおり `deviceAuthorizationConfig` から読む。
ストアは、ルートが読み込んでいた `features/device-authorization-grant/store.ts` の `deviceAuthorizationStore` の代わりに、device-authorization-grant の機能の `context` が依存に足したもの（`deviceAuthorizationStore`）を読む。どちらも同じオブジェクトである。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `isFormUrlEncoded(request)` と同じ比べ方を、マッパーが取り出した `Content-Type` の値に対してする。`http.ts` の関数は、認可エンドポイントを共有のステップに移したときに、使う Route Handler が無くなったので消した。

## parseDeviceAuthorizationRequest <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request.ts#parseDeviceAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップ。今までの処理と同じく、`Content-Type` がフォームの形式でなければ 400 の `invalid_request` にし、同じ名前のパラメータが繰り返されていれば、最初に繰り返された名前を出して 400 の `invalid_request` にする。応答を返す代わりに `DeviceAuthorizationEndpointError` を投げ、`[respond-error]` のブロックに返させる。
ボディを読めなかったとき（`null`）は投げて、500 の `server_error` にする。

## respondDeviceAuthorizationError <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond-error.ts#respondDeviceAuthorizationError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップ。今までの `catch` の処理と同じく、`DeviceAuthorizationError` はそのステータス、`error`、`error_description` で、`TokenError` はそれに `WWW-Authenticate` を加えて、ほかの値は 500 の `server_error` で、キャッシュさせない応答の記述にする。`parseDeviceAuthorizationRequest()` が投げる `DeviceAuthorizationEndpointError` は、その記述（400 の `invalid_request`）を返す。

## respondDeviceAuthorization <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond.ts#respondDeviceAuthorization -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップ。今までの `noStoreJson(buildDeviceAuthorizationResponse(record, config.issuer))` と同じボディとヘッダーの、200 の記述を返す。レスポンスにするのは `POST` の `toResponse()` である。
発行者の URL は、`provider.ts` の `config` の代わりに依存の設定から読む。どちらも同じオブジェクトである。

## validateDeviceAuthorizationRequest <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request.ts#validateDeviceAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device-authorization -->
Hono と同じ内容の共有のステップ。今までのブロックと同じ順に、グラントの登録、`scope`、クライアントに登録したスコープ、`offline_access`、OP が宣言したスコープを確かめる。
`requireOpenIdScope` は、`provider.ts` の `config` の代わりに依存の設定から読む。どちらも同じオブジェクトである。

## POST <!-- nextjs:app/(device-authorization-grant)/device_authorization/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `deviceAuthorization()` の呼び出し: 引数 `deps` を足した / `toResponse()` の呼び出し を足した / `withCors()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`deviceAuthorization()` に渡す。返った応答の記述を `toResponse()` でレスポンスにし、今までどおり `clientCors` のヘッダーを付ける。
署名鍵を読み込めないときは、503 の `server_error`（`signingKeysUnavailable()`）で応答するようになる。今までのデバイス認可エンドポイントは、鍵を読まずに応答していた。鍵を使わないエンドポイントも止めるのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## backchannelAuthentication <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline.ts#backchannelAuthentication -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:backchannel-authentication -->
バックチャネル認証エンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。名前は、Next.js の Route Handler でブロックを持つ関数と同じにした。
ルートは `dependenciesOf()` と `c.req.raw` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。どの応答にも付けるヘッダーは無いので、`responseHeaders` は持たない。
ブロックの並び、マーカー、ステップが投げたら `respondBackchannelAuthenticationError()` で応答する形は変えない。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

<!-- 関連するテスト（10）: should acknowledge a request for a known user with an auth_req_id it can poll with / should answer a wrong client secret with 401 invalid_client and WWW-Authenticate / should answer a login_hint that matches no user with 400 unknown_user_id / should answer a request without a hint with 400 invalid_request / should answer a client registered for the ping delivery mode with 400 unauthorized_client / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider / should answer authorization_pending while the user has not decided / should reject an auth_req_id presented by a different client / should authenticate a client assertion at the backchannel authentication endpoint。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: バックチャネル認証の応答（ステータス、ボディ、`WWW-Authenticate`、no-store）は変わらないので、アプリを通す既存のテストは移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数と記述に合わせて直し、マッパーのテスト（request.test.ts）と `noStore()` のテスト（response.test.ts）を足した。

## backchannelAuthenticationRequestOf <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/request.ts#backchannelAuthenticationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:backchannel-authentication -->
バックチャネル認証リクエストから、ステップが読む値（`Content-Type`、`Authorization`、ボディ）を Web 標準の `Request` で取り出すマッパーを足す。
ボディはここで一度だけ読み、`Content-Type` を確かめる前に読む。Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parseBackchannelAuthenticationRequest()` が 500 の `server_error` にする。
投げずに生の値を返し、確かめるのはステップに任せる。

## noStore <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/response.ts#noStore -->

<!-- 自動要約: 宣言を `noStore(c)` から `noStore(response)` に変えた / `return { ...response, headers }` を足した / 処理 `c.header('Cache-Control', 'no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / 処理 `終わり` を消した / JSDoc を変えた -->
<!-- 届く先: hono:backchannel-authentication -->
リクエストコンテキストにヘッダーを設定せず、応答の記述に `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。失効エンドポイントとデバイス認可エンドポイントの `noStore()` と同じ形である。
レスポンスが指定したヘッダーを同じ名前なら優先するのは、今まで `noStore(c)` の後に `c.header()` でヘッダーを設定していた順と同じである。

## authenticateCibaClient <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient -->

<!-- 自動要約: 宣言を `authenticateCibaClient(c, params, authorization)` から `authenticateCibaClient(deps, params, authorization)` に変えた / 処理 `const tokenClientResolver = deps.tokenClientResol…`: 式を書き換えた / `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:backchannel-authentication -->
リクエストコンテキストではなく、使う依存（クライアントの認証の依存と `tokenClientResolver`）だけを受け取り、共有の `verifyPresentedClientCredential()` にそのまま渡す。
前の変更で `dependenciesOf(c)` で渡していた、移行の形を終える。`tokenClientResolver` は、今まで `c.get()` で読んでいたものと同じ、依存の値である。
クライアントを認証する内容と順序は変えない。

## createBackchannelAuthenticationRequest <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/create-request.ts#createBackchannelAuthenticationRequest -->

<!-- 自動要約: 宣言を `createBackchannelAuthenticationRequest(c, params, client)` から `createBackchannelAuthenticationRequest(deps, params, client)` に変えた / `return processBackchannelAuthenticationRequest({ …`: 引数の `cibaStore` を `deps.cibaAuthenticationRequestStore` に変えた / `return processBackchannelAuthenticationRequest({ …`: 引数の `: deps.cibaUserResolver` を足した / `processBackchannelAuthenticationRequest()` の呼び出し: 引数の `cibaStore` を `deps.cibaAuthenticationRequestStore` に変えた / `processBackchannelAuthenticationRequest()` の呼び出し: 引数の `: deps.cibaUserResolver` を足した / 処理 `const cibaStore = c.get('cibaAuthenticationReques…` を消した -->
<!-- 届く先: hono:backchannel-authentication -->
リクエストコンテキストではなく、使う依存（`cibaAuthenticationRequestStore` と `cibaUserResolver`）だけを受け取る。どちらも ciba の機能の `context` のフックが依存に足すもので、今まで `c.get()` で読んでいたものと同じである。`createApp()` か `applyOidc()` に渡した `cibaUserResolver` も、今までどおり既定の処理の代わりに使われる。
検証の順序、保存するレコード、返すボディは変えない。
このファイルは Next.js の OP と共有するので、JSDoc の、`login_hint` からユーザーを特定する処理を差し替える方法に、Next.js では `features/ciba/user.ts` の `resolveCibaUser()` を書き換えることを足し、Hono の置き場所だけを指していた既定の処理の場所の注記を外した。

## parseBackchannelAuthenticationRequest <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request.ts#parseBackchannelAuthenticationRequest -->

<!-- 自動要約: 宣言を `parseBackchannelAuthenticationRequest(c)` から `parseBackchannelAuthenticationRequest(input)` に変えた / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `input.` を足した / 条件 `!isFormUrlEncoded(input.contentType ?? '')`: `?? ''` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `input.` を足した / `isFormUrlEncoded()` の呼び出し: 引数の `?? ''` を足した / 条件 `input.body === null` を足した（失敗で抜ける） -->
<!-- 届く先: hono:backchannel-authentication -->
リクエストコンテキストを受け取らず、マッパー（`backchannelAuthenticationRequestOf()`）が取り出した値を受け取る同期の関数にする。
`Content-Type` を最初に確かめる順と、繰り返したパラメータを名前を出して拒否することは変えない。
ボディを読めなかったとき（`null`）は、移す前に `c.req.text()` が投げたときと同じく、投げて 500 の `server_error` にする。

## respondBackchannelAuthenticationError <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond-error.ts#respondBackchannelAuthenticationError -->

<!-- 自動要約: 宣言を `respondBackchannelAuthenticationError(c, error)` から `respondBackchannelAuthenticationError(error)` に変えた / `return noStore(error.response)`: `c.json()` を `noStore()` に置き換えた / `return noStore(error.response)`: 引数 `error.response` を足した / `return noStore(error.response)`: 引数 `error.response.body` を消した / `return noStore(error.response)`: 引数 `error.response.status` を消した / `noStore()` の呼び出し を足した（2 箇所） -->
<!-- 届く先: hono:backchannel-authentication -->
フレームワークのレスポンスを作らず、OAuth のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、`WWW-Authenticate` と、キャッシュさせないヘッダーは変えない。`BackchannelAuthenticationEndpointError` が指定したヘッダーを、キャッシュさせないヘッダーより優先することも変えない。

## respondBackchannelAuthentication <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond.ts#respondBackchannelAuthentication -->

<!-- 自動要約: 宣言を `respondBackchannelAuthentication(c, response)` から `respondBackchannelAuthentication(response)` に変えた / `return noStore({ status, body })`: `c.json()` を `noStore()` に置き換えた / `return noStore({ status, body })`: 引数の 式を書き換えた / `noStore()` の呼び出し を足した / `noStore()` の呼び出し を消した / JSDoc を変えた -->
<!-- 届く先: hono:backchannel-authentication -->
フレームワークのレスポンスを作らず、`auth_req_id` を含むボディを、キャッシュさせないヘッダーを付けた 200 の記述として返す。
リクエストコンテキストを使わなくなったので、受け取るのはボディだけになる。ボディの内容は変えない。

## backchannelAuthentication <!-- nextjs:app/(ciba)/backchannel_authentication/route.ts#backchannelAuthentication -->

<!-- 自動要約: 宣言を `backchannelAuthentication(request)` から `backchannelAuthentication(deps, request)` に変えた / ステップ「バックチャネル認証リクエストを解析する」 を足した / ステップ「クライアントを認証する」 を足した / ステップ「要求されたスコープを登録内容と照合する」 を足した / ステップ「login_hint のユーザーで保留リクエストを作る」 を足した / ステップ「auth_req_id で応答する（no-store）」 を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
バックチャネル認証エンドポイントのブロックを、Hono のパイプラインと同じ並びとマーカーで、共有のステップを呼ぶ形にした。依存とリクエストを受け取り、応答の記述を返す。リクエストの値はマッパー（`backchannelAuthenticationRequestOf()`）で取り出してステップに渡し、ブロックの間の値は戻り値で受け渡す。
今まで `try` の外にあった `Content-Type` の確認、ボディの読み取り、繰り返したパラメータの確認も、`[parse-request]` のブロックとして `try` の中に入る。ボディを読めないリクエストは、Next.js の既定の 500 ではなく、キャッシュさせない 500 の `server_error` の JSON になる。それ以外の応答（ステータス、ボディ、`WWW-Authenticate`、no-store）は変わらない。
クライアントは `provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探し、`login_hint` のユーザーは依存の `cibaUserResolver`（ciba の機能の `context` のフックが入れる `resolveCibaUser(deps, …)`）で特定する。ユーザーストアは、今まで渡していた `provider.ts` の `stores` と同じオブジェクトである。

## backchannelAuthenticationRequestOf <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/request.ts#backchannelAuthenticationRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono の `features/ciba/endpoints/backchannel-authentication/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`backchannelAuthentication()` が受け取った `Request` から、ステップが読む `Content-Type`、`Authorization` とボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。
今までの処理は `Content-Type` を確かめてからボディを読んだが、これからは確かめる前に読む。フォームでないボディは読めても読めなくても、今までどおり 400 の `invalid_request` になる。

## noStore <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/response.ts#noStore -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のファイルにある関数。応答の記述に、今までの `noStoreJson()` と `oauthError()` が付けていた `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。
今までの `oauthError()` はキャッシュのヘッダーを渡されたヘッダーの後に設定したが、`noStore()` は記述のヘッダーを優先する。このエンドポイントの応答にキャッシュのヘッダーを指定するものはないので、付くヘッダーは変わらない。

## authenticateCibaClient <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップ。今までのブロックと同じ core の関数を同じ順に呼び、提示された資格情報を取り出し、クライアントを探して、認証の方式と資格情報を確かめる。
クライアントは、`provider.ts` の `clientResolver` の代わりに依存の `tokenClientResolver` から探す。どちらも登録済みのクライアントを dynamic-client-registration の機能のフックで包んだもので、同じクライアントを返す。`verifyPresentedClientCredential()` には、`assembledDependencies` の代わりに依存を渡す。

## createBackchannelAuthenticationRequest <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/create-request.ts#createBackchannelAuthenticationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップ。今までのブロックと同じく、experimental パッケージの `processBackchannelAuthenticationRequest()` でリクエストを検証し、保留中のレコードを保存する。有効期間とポーリングの間隔は、今までどおり `cibaConfig` から読む。
ストアは、ルートが読み込んでいた `features/ciba/store.ts` の `cibaAuthenticationRequestStore` の代わりに、ciba の機能の `context` が依存に足したもの（`cibaAuthenticationRequestStore`）を読む。どちらも同じオブジェクトである。`login_hint` のユーザーは、依存の `cibaUserResolver` で特定する。Next.js では、このフックが `resolveCibaUser()` を依存とともに呼ぶので、ヒントをユーザー名として読む振る舞いも、ユーザーを探すストアも変わらない。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `isFormUrlEncoded(request)` と同じ比べ方を、マッパーが取り出した `Content-Type` の値に対してする。`http.ts` の関数は、認可エンドポイントを共有のステップに移したときに、使う Route Handler が無くなったので消した。

## parseBackchannelAuthenticationRequest <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request.ts#parseBackchannelAuthenticationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップ。今までの処理と同じく、`Content-Type` がフォームの形式でなければ 400 の `invalid_request` にし、同じ名前のパラメータが繰り返されていれば、最初に繰り返された名前を出して 400 の `invalid_request` にする。応答を返す代わりに `BackchannelAuthenticationEndpointError` を投げ、`[respond-error]` のブロックに返させる。
ボディを読めなかったとき（`null`）は投げて、500 の `server_error` にする。

## respondBackchannelAuthenticationError <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond-error.ts#respondBackchannelAuthenticationError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップ。今までの `catch` の処理と同じく、`BackchannelAuthenticationError` はそのステータス、`error`、`error_description` で、`TokenError` はそれに `WWW-Authenticate` を加えて、ほかの値は 500 の `server_error` で、キャッシュさせない応答の記述にする。`parseBackchannelAuthenticationRequest()` が投げる `BackchannelAuthenticationEndpointError` は、その記述（400 の `invalid_request`）を返す。

## respondBackchannelAuthentication <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond.ts#respondBackchannelAuthentication -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップ。今までの `noStoreJson(response)` と同じボディとヘッダーの、200 の記述を返す。レスポンスにするのは `POST` の `toResponse()` である。

## validateCibaClientScope <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/validate-client-scope.ts#validateCibaClientScope -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:backchannel-authentication -->
Hono と同じ内容の共有のステップ。今までのブロックと同じ順に、OP が宣言していないスコープ（`offline_access` を除く）と、クライアントが登録していないスコープを、`/authorize` と同じ規則で拒否する。未知のスコープを含むリクエストをストアに保存しないよう、保留中のリクエストを作るより前に確かめることも変わらない。

## POST <!-- nextjs:app/(ciba)/backchannel_authentication/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `backchannelAuthentication()` の呼び出し: 引数 `deps` を足した / `toResponse()` の呼び出し を足した / `withCors()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`backchannelAuthentication()` に渡す。返った応答の記述を `toResponse()` でレスポンスにし、今までどおり `clientCors` のヘッダーを付ける。
署名鍵を読み込めないときは、503 の `server_error`（`signingKeysUnavailable()`）で応答するようになる。今までのバックチャネル認証エンドポイントは、鍵を読まずに応答していた。鍵を使わないエンドポイントも止めるのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## registerDpopClientMetadata <!-- hono:oidc-provider/features/dpop/steps/validate-dpop-client-metadata.ts#registerDpopClientMetadata -->

<!-- 自動要約: 宣言を `registerDpopClientMetadata(c, metadata, client)` から `registerDpopClientMetadata(metadata, client)` に変えた / `return { dpopRejection }`: 式を書き換えた / 処理 `c.header('Cache-Control', 'no-store')` を消した / 処理 `c.header('Pragma', 'no-cache')` を消した / JSDoc を変えた -->
<!-- 届く先: hono:register -->
リクエストコンテキストを受け取らず、`dpop_bound_access_tokens` が真偽値でないときの 400 の `invalid_client_metadata` を、キャッシュさせないヘッダーを付けた記述（`EndpointResponse`）で返す。ブロックはその記述をそのまま返し、ルートの `sendResponse()` がコンテキストでレスポンスにするので、CORS のミドルウェアが付けたヘッダーも今までどおり残る。
登録エンドポイントの `noStore()` を使わずにヘッダーを書くのは、DPoP の機能が動的クライアント登録の機能なしでも生成されるためで、エラーの型を使わない理由と同じである。登録する値、拒否する値、応答の中身は変えない。

## registerClient <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts#registerClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
クライアント登録エンドポイントのブロックを、依存とリクエストを受け取り応答の記述を返す関数に移す。名前は、Next.js の Route Handler でブロックを持つ関数と同じにした。
ルートは `dependenciesOf()` と `c.req.raw` を渡し、返った記述を `sendResponse()` でルーターのレスポンスにするだけになる。どの応答にも付けるヘッダーは無いので、`responseHeaders` は持たない。
ヘッダーの確認を、ボディを読む `[parse-request]` から新しいステップ `[check-request-headers]` に分け、その前に置く（設計の文書 `apps/map/docs/design-framework-independence.md` で決めた形）。各ブロックは自分のステップが読む値だけを、そのブロックでマッパーから取り出すので、ヘッダーで拒否するリクエストのボディは今までどおり読まない。
ブロックの並び、マーカー、ステップが投げたら `respondRegistrationError()` で応答する形は変えない。dpop の機能のブロックは、拒否の記述をそのまま返す。
地図の根は、ブロックを持つこの関数になる。ルートの登録の行は根の外に出るので、理由付きの追えない配線として残る。

<!-- 関連するテスト（55）: should register dpop_bound_access_tokens true, keep it with the stored client and return it in the 201 response / should register dpop_bound_access_tokens %s as false and return it / should refuse dpop_bound_access_tokens that is %s with an uncacheable 400 invalid_client_metadata, and store nothing / should answer the other metadata errors first / should refuse an invalid dpop_bound_access_tokens before it checks the inventory cap / should register the value of the software statement over the plain value / should check the value a customClientMetadata validator registered in place of the value of the request / should check the value of the request when the customClientMetadata validator registered nothing / should keep the CORS headers on a refused dpop_bound_access_tokens / should require a proof of a client registered through POST /register with dpop_bound_access_tokens true ほか 45。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアント登録の応答（ステータス、ボディ、`WWW-Authenticate`、no-store）と、ボディを読む前にヘッダーで拒否する順序は変わらないので、アプリを通す既存のテスト（`pipeline.test.ts`、dpop の機能の登録のテストなど）は移す前と同じ応答を返すことの確かめに使う。ステップを直接呼ぶテストは新しい引数と記述に合わせて直し、ヘッダーの確認のテスト（`check-request-headers.test.ts`）、マッパーのテスト（`request.test.ts`）、`noStore()` のテスト（`response.test.ts`）を足した。

## initialAccessTokenOf <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/request.ts#initialAccessTokenOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
クライアント登録リクエストから、`[verify-initial-access-token]` のステップが読む `Authorization` のヘッダーを、Web 標準の `Request` で取り出すマッパーを足す。ボディは読まない。
投げずに生の値を返し、Bearer のトークンを取り出すのはステップに任せる。

## registrationBodyOf <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/request.ts#registrationBodyOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
`[parse-request]` のブロックでボディを読むマッパーを足す。ボディは一度だけ、今までどおりヘッダーを確かめた後に読む。
Hono の `c.req.text()` のキャッシュは通らないので、前のミドルウェアがボディを読んでいると `null` になり、`parseRegistrationRequest()` が 500 の `server_error` にする。

## registrationHeadersOf <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/request.ts#registrationHeadersOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
`[check-request-headers]` のステップが読む `Content-Type` と `Content-Length` を取り出すマッパーを足す。ボディを読まないので、ヘッダーで拒否するリクエストには、今までどおりボディを読まずに応答できる。

## noStore <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/response.ts#noStore -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
`sendRegistrationResponse()` の代わりに、応答の記述に `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。ほかのエンドポイントの `noStore()` と同じ形である。
ステップが指定したヘッダー（`WWW-Authenticate` など）を同じ名前なら優先するのは、今まで後から `c.header()` で設定していた順と同じである。ボディの無い記述は、今までの `body: null` と同じくボディなしで応答する。

## checkRegistrationRequestHeaders <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/check-request-headers.ts#checkRegistrationRequestHeaders -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:register -->
設計の文書で決めた、ヘッダーで確かめる新しいステップ。今まで `parseRegistrationRequest()` が最初にしていた、`Content-Type` が `application/json` であることと、`Content-Length` が `maxRegistrationBodyBytes` を超えないことの確認を、ボディを読む前のステップとして分けた。拒否する条件、応答、確かめる順は変えない。
マッパーがボディを先に読む形にすると、大きすぎるボディをメモリに読み込まずに拒否する今の振る舞いを保てないためである。

## parseRegistrationRequest <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/parse-request.ts#parseRegistrationRequest -->

<!-- 自動要約: 宣言を `parseRegistrationRequest(c)` から `parseRegistrationRequest(deps, input)` に変えた / 条件 `input.body === null`: 式を書き換えた / `isJson()` の呼び出し を消した / `throw Error`: `new RegistrationEndpointError()` を `new Error()` に置き換えた / `throw Error`: 引数の 式を書き換えた / `return parseClientRegistrationBody(input.body, { …`: 引数 `input.body` を足した -->
<!-- 届く先: hono:register -->
リクエストコンテキストを受け取らず、マッパー（`registrationBodyOf()`）が読んだボディを受け取る同期の関数にする。ヘッダーの確認は `checkRegistrationRequestHeaders()` に移した。ボディのバイト数の上限と JSON の形の確認は変えない。
ボディを読めなかったとき（`null`）は、移す前に `c.req.text()` が投げたときと同じく、投げて 500 の `server_error` にする。

## respondRegistrationError <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond-error.ts#respondRegistrationError -->

<!-- 自動要約: 宣言を `respondRegistrationError(c, error)` から `respondRegistrationError(error)` に変えた / `return noStore(error.response)`: `sendRegistrationResponse()` を `noStore()` に置き換えた / `return noStore(error.response)`: 引数 `c` を消した / `sendRegistrationResponse()` の呼び出し を `noStore()` の呼び出し に置き換えた（3 箇所） / `return noStore({ status, body })`: `sendRegistrationResponse()` を `noStore()` に置き換えた（2 箇所） / `return noStore({ status, body })`: 引数 `c` を消した（2 箇所） -->
<!-- 届く先: hono:register -->
フレームワークのレスポンスを作らず、登録のエラーレスポンスを記述として返す。
投げられた値ごとのステータス、ボディ、ヘッダーと、キャッシュさせないヘッダーは変えない。

## respondRegistration <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond.ts#respondRegistration -->

<!-- 自動要約: 宣言を `respondRegistration(c, client)` から `respondRegistration(client)` に変えた / `return noStore({ status, body })`: `sendRegistrationResponse()` を `noStore()` に置き換えた / `return noStore({ status, body })`: 引数 `c` を消した / `sendRegistrationResponse()` の呼び出し を `noStore()` の呼び出し に置き換えた -->
<!-- 届く先: hono:register -->
フレームワークのレスポンスを作らず、登録したクライアントの情報を、キャッシュさせないヘッダーを付けた 201 の記述として返す。
リクエストコンテキストを使わなくなったので、受け取るのはクライアントだけになる。ボディの内容は変えない。

## storeRegisteredClient <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts#storeRegisteredClient -->

<!-- 自動要約: 宣言を `storeRegisteredClient(c, client)` から `storeRegisteredClient(deps, client)` に変えた / 処理 `const config = deps.dynamicClientRegistrationConf…`: 式を書き換えた / 処理 `const store = deps.dynamicClientStore`: 式を書き換えた -->
<!-- 届く先: hono:register -->
リクエストコンテキストではなく、使う依存（`dynamicClientRegistrationConfig` と `dynamicClientStore`）だけを受け取る。どちらも dynamic-client-registration の機能の `context` のフックが依存に足すもので、今まで `c.get()` で読んでいたものと同じである。
上限の確認、保存するレコード、同時の登録で上限を超えたときの削除は変えない。

## signingAlgsOf <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#signingAlgsOf -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `return […]`: `(keys ?? [])` を `keys` に変えた / 繰り返し `keys.map(…)`: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:register -->
鍵の集合を `undefined` でも受け付けていたのは、`c.get()` の値に型が無かったためである。依存の `idTokenSigningKeys` と `userinfoSigningKeys` は必ず鍵の配列なので、`?? []` を外し、引数を読み取り専用の配列にした。
Next.js の同じ関数と同じ形なので、両方のツリーが同じファイルを共有する。返す値は変わらない。

<!-- 関連するテスト（55）: should register dpop_bound_access_tokens true, keep it with the stored client and return it in the 201 response / should register dpop_bound_access_tokens %s as false and return it / should refuse dpop_bound_access_tokens that is %s with an uncacheable 400 invalid_client_metadata, and store nothing / should answer the other metadata errors first / should refuse an invalid dpop_bound_access_tokens before it checks the inventory cap / should register the value of the software statement over the plain value / should check the value a customClientMetadata validator registered in place of the value of the request / should check the value of the request when the customClientMetadata validator registered nothing / should keep the CORS headers on a refused dpop_bound_access_tokens / should require a proof of a client registered through POST /register with dpop_bound_access_tokens true ほか 45。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 返すアルゴリズムは変わらないので、登録できる署名アルゴリズムを確かめる既存のテスト（`validate-metadata.test.ts` の should bound the signed response algs to the algs of the provider signing keys など）と、アプリを通す登録のテストがそのまま確かめる。

## verifyRegistrationAccess <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-initial-access-token.ts#verifyRegistrationAccess -->

<!-- 自動要約: 宣言を `verifyRegistrationAccess(c)` から `verifyRegistrationAccess(deps, input)` に変えた / 処理 `const config = deps.dynamicClientRegistrationConf…`: 式を書き換えた / `readBearerToken()` の呼び出し: 引数の 式を書き換えた / `throw RegistrationEndpointError`: 引数の `body: null,` を消した（2 箇所） -->
<!-- 届く先: hono:register -->
リクエストコンテキストではなく、使う依存（`dynamicClientRegistrationConfig`）と、マッパー（`initialAccessTokenOf()`）が取り出した `Authorization` を受け取る。
401 の記述からは `body: null` を除いた。`EndpointResponse` ではボディを持たないことがボディなしを表すので、応答は変わらない。

## resolveRegistrationMetadata <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-software-statement.ts#resolveRegistrationMetadata -->

<!-- 自動要約: 宣言を `resolveRegistrationMetadata(c, registration)` から `resolveRegistrationMetadata(deps, registration)` に変えた / 処理 `const config = deps.dynamicClientRegistrationConf…`: 式を書き換えた -->
<!-- 届く先: hono:register -->
リクエストコンテキストではなく、使う依存（`dynamicClientRegistrationConfig`）だけを受け取る。今まで `c.get()` で読んでいたものと同じ設定である。
ソフトウェアステートメントを求める条件と、適用の仕方は変えない。

## registerDpopClientMetadata <!-- nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-client-metadata.ts#registerDpopClientMetadata -->

<!-- 自動要約: app/_oidc-provider/features/dpop/register.ts から移した / `return { dpopRejection }`: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:register -->
`features/dpop/register.ts` の関数を、Hono と同じ内容の共有のステップに移した（import の拡張子だけが違う）。`dpop_bound_access_tokens` が真偽値でないときの拒否は、`Response` の代わりに、同じステータス、ボディ、キャッシュのヘッダーの記述で返す。ブロックはその記述をそのまま返し、`POST` の `toResponse()` がレスポンスにして `withCors()` が CORS のヘッダーを付けるので、応答は変わらない。登録する値と拒否する値も変えない。

## initialAccessTokenOf <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/request.ts#initialAccessTokenOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のマッパー。`[verify-initial-access-token]` のブロックで、今までと同じく `Authorization` のヘッダーを読む。ボディは読まない。

## registrationBodyOf <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/request.ts#registrationBodyOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のマッパー。今までの `request.text()` と同じく、ヘッダーを確かめた後の `[parse-request]` のブロックでボディを一度だけ読む。読めなければ投げる代わりに `null` を返し、`parseRegistrationRequest()` が投げるので、今までどおりキャッシュさせない 500 の `server_error` になる。

## registrationHeadersOf <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/request.ts#registrationHeadersOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のマッパー。`[check-request-headers]` のブロックで、今までと同じく `Content-Type` と `Content-Length` を読む。ボディは読まない。

## noStore <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/response.ts#noStore -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のファイルにある関数。応答の記述に、今までの `registrationJson()` と `registration401()` が付けていた `Cache-Control: no-store` と `Pragma: no-cache` を足して返す。ステップが指定したヘッダー（401 の `WWW-Authenticate`）は残すので、付くヘッダーは変わらない。

## checkRegistrationRequestHeaders <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/check-request-headers.ts#checkRegistrationRequestHeaders -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までの `[check-request-headers]` のブロックと同じ順に、`Content-Type` が `application/json` でないリクエストと、`Content-Length` が `maxRegistrationBodyBytes` を超えるリクエストを、ボディを読まずに 400 の `invalid_client_metadata` にする。応答を返す代わりに `RegistrationEndpointError` を投げ、`[respond-error]` のブロックが同じ応答を返す。

## parseRegistrationRequest <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/parse-request.ts#parseRegistrationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までのブロックと同じく、`parseClientRegistrationBody()` でボディの大きさと JSON の形を確かめ、`software_statement` をほかのメタデータから分ける。ボディを読めなかったとき（`null`）は投げて、今までどおり 500 の `server_error` にする。
署名鍵の読み込みは、このブロックから `POST` の `dependencies()` に移った。

## respondRegistrationError <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond-error.ts#respondRegistrationError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までの `catch` の処理と同じく、登録のエラーは形で見分けて 400 の `error` と `error_description` に、ほかの値は 500 の `server_error` にし、キャッシュさせない記述で返す。ステップが投げる `RegistrationEndpointError`（ヘッダーの確認の 400、初期アクセストークンの 401、登録数の上限の 429）には、その記述を返す。どれも今まで各ブロックが返していた応答と同じである。

## respondRegistration <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond.ts#respondRegistration -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までの `registrationJson(…, 201)` と同じボディとヘッダーの、201 の記述を返す。レスポンスにするのは `POST` の `toResponse()` である。

## inventoryCapError <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts#inventoryCapError -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップのファイルにある関数。今までの二つの `registrationJson(…, 429)` と同じ、固定のボディの 429 の `too_many_registrations` を、投げるエラーとして作る。`Retry-After` を付けないことも変わらない。

## storeRegisteredClient <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts#storeRegisteredClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までの `[store-client]` のブロックと同じく、保存の前と後で登録数を数え、`client_secret` をハッシュにしてから `toClientRegistration()` のレコードを保存し、同時の登録で上限を超えたらこの登録を削除して 429 にする。
ストアと設定は、ルートが読み込んでいた `dynamicClientStore` と `dynamicClientRegistrationConfig` の代わりに、dynamic-client-registration の機能の `context` のフックが依存に入れたものを読む。どちらも同じオブジェクトである。

## validateRegistrationMetadata <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#validateRegistrationMetadata -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までの `[validate-metadata]` のブロックと同じ選択肢で `validateClientMetadata()` を呼び、`buildRegisteredClient()` でクライアントを作る。補助の関数（`registrableGrantTypes()` など）も、ルートから同じ内容のまま同じファイルに移った。
登録できる署名アルゴリズムは、ブロックで読み込んだ鍵の代わりに、依存の `idTokenSigningKeys` と `userinfoSigningKeys` から得る。どちらも `loadSigningKeys()` が返すのと同じ集合なので、受け付ける値は変わらない。プロバイダーの設定も、依存の `config`（`provider.ts` の `config` と同じオブジェクト）から読む。

## verifyRegistrationAccess <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-initial-access-token.ts#verifyRegistrationAccess -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:register -->
Hono と同じ内容の共有のステップ。今までの `[verify-initial-access-token]` のブロックと同じく、設定に `verifyInitialAccessToken` がなければ通し、`Bearer` トークンがなければエラーコードのない 401、設定の関数が拒否したら `invalid_token` の 401 にする。応答を返す代わりに、同じヘッダーの記述を持つ `RegistrationEndpointError` を投げる。
設定は依存の `dynamicClientRegistrationConfig`（ルートが読み込んでいたのと同じオブジェクト）から読む。

## resolveRegistrationMetadata <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-software-statement.ts#resolveRegistrationMetadata -->

<!-- 自動要約: app/(dynamic-client-registration)/register/route.ts から移した / 宣言を `resolveRegistrationMetadata(config, registration)` から `resolveRegistrationMetadata(deps, registration)` に変えた / 処理 `const config = deps.dynamicClientRegistrationConf…` を足した -->
<!-- 届く先: nextjs:register -->
ルートの関数を、Hono と同じ内容の共有のステップに移した。設定を引数で受け取る代わりに、依存の `dynamicClientRegistrationConfig`（同じオブジェクト）から読む。ソフトウェアステートメントを求める条件と、適用の仕方は変えない。

## POST <!-- nextjs:app/(dynamic-client-registration)/register/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return withCors(request, clientCors, …)`: 引数の 式を書き換えた / `registerClient()` の呼び出し: 引数 `deps` を足した / `toResponse()` の呼び出し を足した / `withCors()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`registerClient()` に渡す。返った応答の記述を `toResponse()` でレスポンスにし、今までどおり `clientCors` のヘッダーを付ける。
署名鍵を読み込めないときは、リクエストを確かめる前に 503 の `server_error`（`signingKeysUnavailable()`）で応答する。今までは `[parse-request]` のブロックで鍵を読み込んだので、初期アクセストークンの 401 と、`Content-Type` と `Content-Length` の 400 が先に返っていた。鍵を読み込んでから応答するのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## prepareLogin <!-- hono:oidc-provider/endpoints/login/pipeline.ts#prepareLogin -->

<!-- 自動要約: 宣言を `prepareLogin(c)` から `prepareLogin(deps, request)` に変えた / `loadTransaction()` の呼び出し: 引数 `deps` を足した / `loadTransaction()` の呼び出し: 引数 `transactionReferenceOf(request)` を足した / `loadTransaction()` の呼び出し: 引数 `c` を消した / `transactionReferenceOf()` の呼び出し を足した / `return describeLoginScreen(deps, loaded.transacti…`: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:login -->
GET `/login` のブロックを、リクエストコンテキスト `c` の代わりに、依存と Web 標準の `Request` を受け取る形にした。`page.tsx` が `dependenciesOf(c)` と `c.req.raw` を渡す。`[load-transaction]` のブロックは、トランザクションの Cookie と URL の `transaction_id` をマッパー（`transactionReferenceOf()`）で取り出してステップに渡す。ブロックの並びと返す結果は変わらない。

## submitLogin <!-- hono:oidc-provider/endpoints/login/pipeline.ts#submitLogin -->

<!-- 自動要約: 宣言を `submitLogin(c, input)` から `submitLogin(deps, request, input)` に変えた / `rejectCrossOriginFormPost()` の呼び出し: 引数 `deps` を足した / `rejectCrossOriginFormPost()` の呼び出し: 引数 `formPostOriginOf(request)` を足した / `rejectCrossOriginFormPost()` の呼び出し: 引数 `c` を消した / `formPostOriginOf()` の呼び出し を足した / `loadTransaction()` の呼び出し: 引数 `deps` を足した -->
<!-- 届く先: hono:login -->
POST `/login` のブロックを、依存と `Request`、`page.tsx` が読んだフォームの値（`LoginSubmission`）を受け取る形にした。フォームは今までどおり `page.tsx` がルーターのボディの解析で読み、ブロックはヘッダーと URL の値だけをマッパー（`formPostOriginOf()`、`transactionReferenceOf()`、`sessionCookieOf()`）で取り出す。
ステップの順、拒否する条件とそのエラー、返す結果は変わらない。

## formPostOriginOf <!-- hono:oidc-provider/endpoints/login/request.ts#formPostOriginOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:login -->
`[reject-cross-origin-post]` のブロックで、今までステップが `c.req.header()` で読んでいた `Origin` と `Sec-Fetch-Site` のヘッダーを取り出す。ないヘッダーは、今までと同じく `null` にする。ボディは読まない。

## sessionCookieOf <!-- hono:oidc-provider/endpoints/login/request.ts#sessionCookieOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:login -->
`[discard-session-for-fresh-login]` のブロックで、今までステップが `c.req.header('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。ないときは、今までと同じく `null` にする。ボディは読まない。

## transactionReferenceOf <!-- hono:oidc-provider/endpoints/login/request.ts#transactionReferenceOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:login -->
`[load-transaction]` のブロックで、今までステップが読んでいたトランザクションの Cookie（`Cookie` ヘッダー）と、URL の `transaction_id` を取り出す。`transaction_id` は選ばずにすべて返し、一つだけで空でないときに照合に使う判定は、ステップの `urlTransactionIdOf()` がする。マッパーは値を取り出すだけで、core の関数を呼ばないためである。ボディは読まない。

## authenticateEndUser <!-- hono:oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser -->

<!-- 自動要約: 宣言を `authenticateEndUser(c, username, password)` から `authenticateEndUser(deps, username, password)` に変えた / `return (await deps.userStore.authenticate(usernam…`: `deps.` を足した / `userStore.authenticate()` を `deps.userStore.authenticate()` に置き換えた / 処理 `const userStore = c.get('userStore')` を消した / JSDoc を変えた -->
<!-- 届く先: hono:login -->
ユーザーストアを、リクエストコンテキストの代わりに依存の `userStore`（同じオブジェクト）から読む。呼ぶ `authenticate()` と、認証情報が誤っていれば `undefined` を返すことは変わらない。

## describeLoginScreen <!-- hono:oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen -->

<!-- 自動要約: 宣言を `describeLoginScreen(c, transactionId, transaction)` から `describeLoginScreen(deps, transactionId, transaction)` に変えた / 処理 `const loginMethods = []`: `ViewResult` を `LoginMethodDescription` に変えた / `method.render()` の呼び出し を `method.describe()` の呼び出し に置き換えた / 処理 `loginMethods.push({ id, view })`: 引数の 式を書き換えた / `return { kind, transactionId, csrfToken, loginHin…`: 式を書き換えた / `resolveClientDisplay()` の呼び出し: 引数 `deps.clientResolver` を足した -->
<!-- 届く先: hono:login -->
依存を受け取り、クライアントの表示に使う `clientResolver` と `config` を依存（同じオブジェクト）から読む。
機能のログイン方法には、描画（`render()`）の代わりに、表示内容を返す `describe(deps, …)` を呼び、返った値を方法の `id` とともに返す。描画は縁の `page.tsx` が、同じ `id` の方法の `render()` でする（`renderLoginMethods()`）。そのため、このステップは JSX にもリクエストコンテキストにも依存しない。
Google でのログインのボタンの設定と `nonce` の発行は、今までと同じく、画面を組み立てるたびにこのステップで一度ずつ行う。

## discardSessionForFreshLogin <!-- hono:oidc-provider/endpoints/login/steps/discard-session-for-fresh-login.ts#discardSessionForFreshLogin -->

<!-- 自動要約: 宣言を `discardSessionForFreshLogin(c, transactionId, transaction)` から `discardSessionForFreshLogin(deps, transactionId, transaction, session)` に変えた / `authSessionStore.delete()` を `deps.authSessionStore.delete()` に置き換えた / `parseSessionId()` の呼び出し: 引数の 式を書き換えた / `browserSessionStore.delete()` を `deps.browserSessionStore.delete()` に置き換えた / 処理 `const authSessionStore = c.get('authSessionStore')` を消した / 処理 `const browserSessionStore = c.get('browserSession…` を消した -->
<!-- 届く先: hono:login, hono:login-google -->
二つのストアを依存（同じオブジェクト）から読み、ブラウザの OP のセッションを指す `Cookie` ヘッダーを、マッパー（`sessionCookieOf()`）が取り出した値で受け取る。破棄する条件（`prompt` の `login` か `select_account`）と、破棄するものは変わらない。
Google でのログインのコールバックも、同じ関数を、隣の `request.ts` のマッパーの値で呼ぶ。

## establishBrowserSession <!-- hono:oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession -->

<!-- 自動要約: 宣言を `establishBrowserSession(c, subject)` から `establishBrowserSession(deps, subject)` に変えた / `browserSessionStore.set()` を `deps.browserSessionStore.set()` に置き換えた / 処理 `const browserSessionStore = c.get('browserSession…` を消した -->
<!-- 届く先: hono:login, hono:login-google -->
ブラウザのセッションのストアを、依存の `browserSessionStore`（同じオブジェクト）から読む。セッション ID と認証時刻の作り方、保存する値は変わらない。

## handOffToConsent <!-- hono:oidc-provider/endpoints/login/steps/hand-off-to-consent.ts#handOffToConsent -->

<!-- 自動要約: 宣言を `handOffToConsent(c, transactionId, subject, sessionId, authTime)` から `handOffToConsent(deps, transactionId, subject, sessionId, authTime)` に変えた / `authSessionStore.set()` を `deps.authSessionStore.set()` に置き換えた / 処理 `const authSessionStore = c.get('authSessionStore')` を消した -->
<!-- 届く先: hono:login, hono:login-google -->
認証セッションのストアを、依存の `authSessionStore`（同じオブジェクト）から読む。保存する値と、返すセッションの Cookie は変わらない。

## loadTransaction <!-- hono:oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransaction -->

<!-- 自動要約: 宣言を `loadTransaction(c, submittedTransactionIds)` から `loadTransaction(deps, reference, submittedTransactionIds)` に変えた / `parseTransactionId()` の呼び出し: 引数の 式を書き換えた / `validateTransactionId()` の呼び出し: 引数の `getTransactionIdFromUrl` を `urlTransactionIdOf` に変えた / `validateTransactionId()` の呼び出し: 引数の `c.req` を `reference` に変えた / `validateTransactionId()` の呼び出し: 引数の `url` を `urlTransactionIds` に変えた / `getTransactionIdFromUrl()` の呼び出し を `urlTransactionIdOf()` の呼び出し に置き換えた -->
<!-- 届く先: hono:login -->
トランザクションのストアを依存から読み、トランザクションの Cookie と URL の `transaction_id` を、マッパー（`transactionReferenceOf()`）が取り出した値で受け取る。
URL の `transaction_id` は、今まで core の `getTransactionIdFromUrl()` で URL から読んでいた。取り出した値の一覧から同じ規則（一つだけで空でないときに限る）で選ぶ `urlTransactionIdOf()` に代わったので、`getTransactionIdFromUrl()` はこの根から届かなくなる。照合と、拒否するときのエラーは変わらない。
Cookie が無いときのエラーには、ID が一致しないときと同じコード `invalid_transaction_binding` を付けた。同じステップを呼ぶ Next.js のログインが、エラーページへのリダイレクトにコードを使うためで、Hono などの画面とステータスは変わらない。

## loadTransactionById <!-- hono:oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransactionById -->

<!-- 自動要約: 宣言を `loadTransactionById(c, transactionId)` から `loadTransactionById(deps, transactionId)` に変えた / `return { transaction }`: `deps.` を足した / `getAuthTransaction()` の呼び出し: 引数の `deps.` を足した / 処理 `const transactionStore = c.get('transactionStore')` を消した -->
<!-- 届く先: hono:login, hono:login-google -->
トランザクションのストアを、依存の `transactionStore`（同じオブジェクト）から読む。読み込みと、見つからないときと期限切れのときのエラーは変わらない。

## urlTransactionIdOf <!-- hono:oidc-provider/endpoints/login/steps/load-transaction.ts#urlTransactionIdOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:login -->
URL の `transaction_id` の値の一覧から、照合に使う値を選ぶ。一つだけで空でないときはその値を、ないとき、空のとき、繰り返されたときは `undefined` を返す。今まで使っていた core の `getTransactionIdFromUrl()` と同じ規則である。`undefined` は Cookie の ID と一致しないので、どの場合も今までと同じく 400 のエラーになる。

## recordLoginFailure <!-- hono:oidc-provider/endpoints/login/steps/record-login-failure.ts#recordLoginFailure -->

<!-- 自動要約: 宣言を `recordLoginFailure(c, transactionId, transaction)` から `recordLoginFailure(deps, transactionId, transaction)` に変えた / `handleLoginFailure()` の呼び出し: 引数の `deps.` を足した / 処理 `const transactionStore = c.get('transactionStore')` を消した -->
<!-- 届く先: hono:login -->
トランザクションのストアを、依存の `transactionStore`（同じオブジェクト）から読む。失敗の数え方と、上限に達したときにトランザクションを削除することは変わらない。

## rejectCrossOriginFormPost <!-- hono:oidc-provider/endpoints/login/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost -->

<!-- 自動要約: 宣言を `rejectCrossOriginFormPost(c)` から `rejectCrossOriginFormPost(deps, input)` に変えた / `isSameOriginFormPost()` の呼び出し: 引数 `input` を足した / `isSameOriginFormPost()` の呼び出し: 引数 `deps.config.issuer` を足した / `isSameOriginFormPost()` の呼び出し: 引数 `{ origin: c.req.header('Origin') ?? nul…` を消した / `isSameOriginFormPost()` の呼び出し: 引数 `c.get('config').issuer` を消した / JSDoc を変えた -->
<!-- 届く先: hono:login -->
`Origin` と `Sec-Fetch-Site` を、マッパー（`formPostOriginOf()`）が取り出した値で受け取り、比べる `issuer` を依存の `config`（同じオブジェクト）から読む。判定（`isSameOriginFormPost()`）と、403 のエラーは変わらない。
拒否するときのエラーには、コード `cross_origin_request`（`cookies.ts` の `CROSS_ORIGIN_FORM_POST_ERROR`）も入れた。同じステップを呼ぶ Next.js のログインが、このコードで OP のエラーページへリダイレクトする。Hono などの画面に出す説明と 403 は変わらない。

## loginMethodsOf <!-- hono:oidc-provider/features/feature.ts#loginMethodsOf -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: hono:login -->
返すログイン方法の型を、機能の `FeatureLoginMethod` にした。表示内容を返す `describe()`（`describe-login-screen` のステップが呼ぶ）と、それを描画する `render()`（`page.tsx` が呼ぶ）を持つ。並べる順と中身は変わらない。

## completeGoogleLogin <!-- hono:oidc-provider/features/google-login/endpoints/login-google/pipeline.ts#completeGoogleLogin -->

<!-- 自動要約: 宣言を `completeGoogleLogin(c)` から `completeGoogleLogin(deps, googleLogin, request, submission)` に変えた / `verifyGoogleLoginCallback()` の呼び出し: 引数 `deps` を足した / `verifyGoogleLoginCallback()` の呼び出し: 引数 `googleLogin` を足した / `verifyGoogleLoginCallback()` の呼び出し: 引数 `googleCallbackCookiesOf(request)` を足した / `verifyGoogleLoginCallback()` の呼び出し: 引数 `submission` を足した / `verifyGoogleLoginCallback()` の呼び出し: 引数 `c` を消した -->
<!-- 届く先: hono:login-google -->
パスワードによるログインと共有するステップ（`loadTransactionById()`、`discardSessionForFreshLogin()`、`establishBrowserSession()`、`handOffToConsent()`）と同じく、`[verify-google-callback]` のステップも依存と値を受け取るようになったので、パイプラインはリクエストコンテキストを受け取らず、依存、Google でのログインの設定、`Request`、`page.ts` が読んだフォームの値（`GoogleCallbackSubmission`）を受け取る。`Cookie` ヘッダーは、隣の `request.ts` のマッパー（`googleCallbackCookiesOf()`、`sessionCookieOf()`）で取り出す。
`config.googleLogin` が未設定なら 404 にする確認は、このパイプラインから `page.ts` に移した。フォームを読むのが `page.ts` になったので、確認をパイプラインに残すと、未設定のときもフォームを先に読むことになり、壊れた multipart の POST への応答が 404 から 500 に変わってしまう。`page.ts` が確認してからフォームを読むので、確認とフォームを読む順は今までと同じで、応答は変わらない。そのため、結果の型（`GoogleLoginOutcome`）から `not_configured` を除き、設定は確認した `page.ts` が引数で渡す。

## sessionCookieOf <!-- hono:oidc-provider/features/google-login/endpoints/login-google/request.ts#sessionCookieOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:login-google -->
Google でのログインのコールバックの `[discard-session-for-fresh-login]` のブロックで、今までステップが `c.req.header('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。ログインのマッパーと同じ内容だが、パイプラインが import してよいのは隣のモジュールとステップなので、このエンドポイントの `request.ts` に置いた。ボディは読まない。

## loginPageParams <!-- hono:oidc-provider/endpoints/login/page.tsx#loginPageParams -->

<!-- 自動要約: 宣言を `loginPageParams(screen)` から `loginPageParams(c, screen)` に変えた / `return { transactionId, csrfToken, loginHint, cli…`: `screen.loginMethods` を `renderLoginMethods(c, screen.loginMetho…` に変えた / `renderLoginMethods()` の呼び出し を足した / JSDoc を変えた -->
<!-- 届く先: なし -->
ステップが返すログイン方法の表示内容を、`renderLoginMethods()` で描画してビューに渡す。そのためにリクエストコンテキストを受け取る。ビューが受け取る `loginMethods`（描画済みの表示）は変わらない。

## renderLoginMethods <!-- hono:oidc-provider/endpoints/login/page.tsx#renderLoginMethods -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`describe-login-screen` のステップが返したログイン方法の表示内容を、同じ `id` の方法の `render()` で描画する。描画を縁に置くため、ステップから移した処理である。並びは変えないので、ログイン画面に並ぶものは今までと同じである。

## buildGoogleSignIn <!-- hono:oidc-provider/features/google-login/sign-in.ts#buildGoogleSignIn -->

<!-- 自動要約: oidc-provider/features/google-login/login-method.tsx から移した / 宣言を `buildGoogleSignIn(c, transactionId, transaction)` から `buildGoogleSignIn(deps, transactionId, transaction)` に変えた / 処理 `const { config } = deps`: 式を書き換えた / 処理 `const googleLogin = config.googleLogin`: `: GoogleLoginConfig | undefined` を消した / `issueGoogleLoginNonce()` の呼び出し: 引数の `c` を `deps` に変えた / `issueGoogleLoginNonce()` の呼び出し: 引数の `get('googleLoginNonceStore')` を `googleLoginNonceStore` に変えた -->
<!-- 届く先: なし -->
`login-method.tsx`（縁）から、共有の `sign-in.ts` に移した。設定と `nonce` のストアを、リクエストコンテキストの代わりに依存の `config` と `googleLoginNonceStore`（同じオブジェクト）から読む。組み立てる属性と、発行する `nonce` は変わらない。`login-method.tsx` の `googleLoginMethod` は、`describe()` でこの関数の結果を返し、`render()` でボタンを描く。

## transactionErrorOutcome <!-- hono:oidc-provider/endpoints/login/screen.ts#transactionErrorOutcome -->

<!-- 自動要約: `LoginError.statusCode` の実装: `code:` を足した / `LoginError.statusCode` の実装: `.code, error` を足した / JSDoc を変えた -->
<!-- 届く先: hono:login, hono:login-google -->
ログインのエラー（`LoginError`）に、トランザクションのエラーのコード（`error.code`）を `code` として足した。Next.js のログインは同じステップを呼び、このコードで OP のエラーページ（`/oidc-error?error=…`）へリダイレクトするので、コードが要る。Hono、Express、Fastify のエラー画面は今までどおり `error`（説明）と `statusCode` で描くので、応答は変わらない。

## verifyGoogleLoginCallback <!-- hono:oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts#verifyGoogleLoginCallback -->

<!-- 自動要約: 宣言を `verifyGoogleLoginCallback(c, googleLogin)` から `verifyGoogleLoginCallback(deps, googleLogin, browser, submission)` に変えた / `handleGoogleLoginRedirect()` の呼び出し: 引数の 式を書き換えた / `resolveGoogleLoginSubject()` の呼び出し: 引数の `accountResolver` を `deps.googleAccountResolver` に変えた / `return { kind, code, error, errorDescription, … }`: `code:` を足した / `return { kind, code, error, errorDescription, … }`: `.code, error` を足した / 処理 `const nonceStore = c.get('googleLoginNonceStore')` を消した -->
<!-- 届く先: hono:login-google -->
検証器、`nonce` のストア、アカウントのリゾルバを、リクエストコンテキストの代わりに依存（同じオブジェクト）から使い、`Cookie` ヘッダーとフォームの値（`credential` と `g_csrf_token`）を引数で受け取る。ボディは自分では読まない。フォームの値は、パッケージのパラメータ名（`GOOGLE_CREDENTIAL_PARAM`、`GOOGLE_CSRF_TOKEN_PARAM`）で `handleGoogleLoginRedirect()` に渡すので、照合と検証の順は変わらない。`select_by` は渡さなくなったが、このステップは今までも使っていない（`handleGoogleLoginRedirect()` の結果の `selectBy` を読まない）。
値がないときと文字列でないときは `undefined` を受け取り、今までの `readGoogleLoginParam()` と同じく、ないものとして `missing_credential` か `csrf_token_missing_in_body` で拒否する。
`LoginError` の `code` が必須になったので、エラーにも `GoogleLoginError` のコード（`error.code`）を入れた。`error` には今までどおり同じコードが入るので、Hono などのエラー画面の表示とステータスは変わらない。

## POST <!-- nextjs:app/(google-login)/login/google/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / 処理 `const { googleLogin } = deps.config`: 式を書き換えた / `return completeGoogleLogin(deps, googleLogin, req…`: `NextResponse.redirect()` を `completeGoogleLogin()` に置き換えた / `return completeGoogleLogin(deps, googleLogin, req…`: 引数 `deps` を足した / `return completeGoogleLogin(deps, googleLogin, req…`: 引数 `googleLogin` を足した -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`config.googleLogin` が設定されていれば `completeGoogleLogin()` に渡す。`config.googleLogin` は、モジュールの `config` の代わりに依存の設定（同じオブジェクト）から読む。
署名鍵を読み込めないときは、フォームを読む前に 503 の `server_error`（`signingKeysUnavailable()`）で応答する。今までは鍵を読まずに続けていた。鍵を読み込んでから応答するのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。そのため `config.googleLogin` が未設定でも、鍵を読めなければ 404 より先に 503 を返す（Hono なども同じ順である）。鍵を読めて未設定のときは、今までどおりフォームを読まずに 404 で応答する。

## startSession <!-- nextjs:app/login/session.ts#startSession -->

<!-- 自動要約: 関数を消した -->
<!-- 届く先: なし -->
Google でのログインのコールバックが OP のセッションを始めるのに使っていた関数を、ファイル（`login/session.ts`）ごと消した。ほかに使うところは無かった。コールバックは、ログインフォームの送信先と同じステップ（`discard-session-for-fresh-login`、`establish-session`、`hand-off-to-consent`）でセッションを確立し、`cookies()` の代わりに `Set-Cookie` で Cookie を付ける。`login/session.ts` は google-login を有効にしていない生成コードにも入っていたので、生成し直すとどの Next.js の生成コードからも無くなる。

## formPostOriginOf <!-- nextjs:app/_oidc-provider/endpoints/login/request.ts#formPostOriginOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のマッパー。`[reject-cross-origin-post]` のブロックで、今までと同じく `Origin` と `Sec-Fetch-Site` のヘッダーを読む。フォームはまだ読まない。

## sessionCookieOf <!-- nextjs:app/_oidc-provider/endpoints/login/request.ts#sessionCookieOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のマッパー。`[discard-session-for-fresh-login]` のブロックで、OP のセッションの Cookie を `Cookie` のヘッダーから読む。今までは `login/session.ts` の `startSession()` が `cookies()` で同じ Cookie を読んでいた。

## transactionReferenceOf <!-- nextjs:app/_oidc-provider/endpoints/login/request.ts#transactionReferenceOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のマッパー。フォームの送信先の `[load-transaction]` のブロックで、今までと同じく、トランザクションの Cookie と URL の `transaction_id` を `Request` から読む。

## transactionErrorOutcome <!-- nextjs:app/_oidc-provider/endpoints/login/screen.ts#transactionErrorOutcome -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のファイルにある関数。トランザクションのエラー（`AuthTransactionError`）を、コード（`code`）、説明（`error`）、ステータスを持つ `LoginError` にする。Next.js のブロックは、今までと同じコードと説明で OP のエラーページへリダイレクトする（`redirectToErrorPageFor()`）。

## authenticateEndUser <!-- nextjs:app/_oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。`[authenticate-user]` のブロックで、今までと同じく `userStore.authenticate()` でユーザー名とパスワードを確かめる。ストアは依存（同じオブジェクト）から読む。

## discardSessionForFreshLogin <!-- nextjs:app/_oidc-provider/endpoints/login/steps/discard-session-for-fresh-login.ts#discardSessionForFreshLogin -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。`prompt` に `login` か `select_account` があるとき、このトランザクションの認証セッションと、Cookie が指す OP のセッションを削除する（OIDC Core 1.0 §3.1.2.1）。今までは `startSession()` が同じことをしていた。

## establishBrowserSession <!-- nextjs:app/_oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。新しいセッション ID と認証時刻で、ブラウザの OP のセッションを保存する。今までは `startSession()` が同じことをしていた。

## handOffToConsent <!-- nextjs:app/_oidc-provider/endpoints/login/steps/hand-off-to-consent.ts#handOffToConsent -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。サブジェクト、認証時刻、セッション ID を同意のステップへの認証セッションとして保存し、OP のセッションの Cookie（`buildSessionCookie()`）を返す。Cookie の属性（`HttpOnly`、`Secure`、`SameSite=Lax`、`Path=/`）は、今まで `startSession()` が `cookies().set()` で付けていたものと同じである。

## loadTransaction <!-- nextjs:app/_oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransaction -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。ログイン画面とフォームの送信先の、両方の `[load-transaction]` のブロックが呼ぶ。Cookie、URL、フォームの `transaction_id` が同じトランザクションを指すときだけ読み込み、そうでなければエラーを返す。ページはそのエラーで今までどおり `notFound()`（404）を、送信先は OP のエラーページへの 303 を返す。
トランザクションの Cookie が無いときのエラーには、今までと同じコード `invalid_transaction_binding` を付けた。送信先のエラーページの説明だけが、Hono と同じ文言になる。

## loadTransactionById <!-- nextjs:app/_oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransactionById -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップにある関数。`loadTransaction()` が、Cookie から読んだ ID でトランザクションを読み込むのに使う。トランザクションが無いか期限切れなら、コード付きのエラーを返す。

## urlTransactionIdOf <!-- nextjs:app/_oidc-provider/endpoints/login/steps/load-transaction.ts#urlTransactionIdOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップにある関数。URL の `transaction_id` の値の一覧から、一つだけで空でないときにその値を返す。core の `getTransactionIdFromUrl()` と同じ規則で、ページの `searchParams` の値（二つ以上なら配列）にも使える。

## recordLoginFailure <!-- nextjs:app/_oidc-provider/endpoints/login/steps/record-login-failure.ts#recordLoginFailure -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。失敗を 1 回数え、試行回数を使い切ればトランザクションを削除する。今まで呼んでいた core の `handleLoginFailure()` と同じ判断で、ブロックは今までどおり、残りがあれば残りの回数を添えてフォームへ、なければ OP のエラーページへ 303 でリダイレクトする。

## rejectCrossOriginFormPost <!-- nextjs:app/_oidc-provider/endpoints/login/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。拒否するときのエラーに、今まで送信先がエラーページへのリダイレクトに使っていたコード `cross_origin_request`（`cookies.ts` の `CROSS_ORIGIN_FORM_POST_ERROR`）を入れた。Next.js の送信先は、今までと同じコードと説明（`CROSS_ORIGIN_FORM_POST_MESSAGE`）で OP のエラーページへリダイレクトする。

## validateLoginCsrfToken <!-- nextjs:app/_oidc-provider/endpoints/login/steps/validate-csrf-token.ts#validateLoginCsrfToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
Hono と同じ内容の共有のステップ。`csrf_token` が一致しなければ、トランザクションのエラーをコード付きの `LoginError` にして返す（`transactionErrorOutcome()`）。送信先は、今までと同じコードと説明で OP のエラーページへリダイレクトする。

## redirectToErrorPageFor <!-- nextjs:app/_oidc-provider/http.ts#redirectToErrorPageFor -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
ステップが返したエラー（`LoginError`）で OP のエラーページへ 303 でリダイレクトする。コードを `error` に、説明（`errorDescription` があればそれ、なければ `error`）を `error_description` に入れる。今までブロックごとに書いていた `redirectToErrorPage(error.code, error.message)` を一つにした。

## redirectWithCookies <!-- nextjs:app/_oidc-provider/http.ts#redirectWithCookies -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
ステップが返した `Set-Cookie` の値を付けて、303 でリダイレクトする。ログインの `[hand-off-to-consent]` が返す OP のセッションの Cookie を、そのまま付けるのに使う。

## signingKeysUnavailable <!-- nextjs:app/_oidc-provider/http.ts#signingKeysUnavailable -->

<!-- 自動要約: `return Response.json({ error, error_description }…`: 引数の `'Failed to load signing key'` を `SIGNING_KEYS_UNAVAILABLE_DESCRIPTION` に変えた -->
<!-- 届く先: nextjs:authorize -->
説明の文字列を `SIGNING_KEYS_UNAVAILABLE_DESCRIPTION` に出した。署名鍵を読み込めないとき、ログイン画面は 503 を返せないのでエラー画面を描く。その説明を Route Handler の 503 と同じ文言にするためで、応答は変わらない。

## loginSubmissionOf <!-- nextjs:app/login/request.ts#loginSubmissionOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
ログインフォームの値を、ステップの入力（`LoginSubmission`）にするマッパー。値を取り出すだけで判断はしない。`transaction_id` が無いか二つ以上あれば空文字列にするので、今までどおり `[load-transaction]` の照合に失敗し、OP のエラーページへ送る。ほかの値は、今までの `String(form.get(…) ?? '')` と同じである。

## submitLogin <!-- nextjs:app/login/submit/route.ts#submitLogin -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login -->
ログインフォームの送信先のブロックを、Hono のパイプラインと同じ並びとマーカーで、共有のステップを呼ぶ形にした。依存とリクエストを受け取り、ステップの結果を今までと同じリダイレクトにする。フォームは、今までどおり送信元を確かめた後に一度だけ読む。
セッションは、`startSession()` と `cookies()` の代わりに `[discard-session-for-fresh-login]`、`[establish-session]`、`[hand-off-to-consent]` のステップが確立し、OP のセッションの Cookie を `Set-Cookie` で付ける（属性は今までと同じ）。トランザクションの Cookie が無いときの OP のエラーページの説明は、Hono と同じ文言になる（コードは今までどおり `invalid_transaction_binding`）。

## describeLoginScreen <!-- nextjs:app/_oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono と同じ内容の共有のステップ。ログイン画面の `[describe-login-screen]` のブロックが呼び、`csrf_token`、`login_hint`、クライアントの表示、機能のログイン方法の表示内容を返す。今までページが自分で組み立てていた内容と同じで、Google でのログインの nonce も、今までどおり画面を描くたびに一度ずつ発行する。

## loginMethodsOf <!-- nextjs:app/_oidc-provider/features/feature.ts#loginMethodsOf -->

<!-- 自動要約: app/_oidc-provider/feature.ts から移した / 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: なし -->
返すログイン方法の型を、Hono などと同じ `describe()` と、ページが描く `render(view)` を持つ `FeatureLoginMethod` にした。ログイン画面のステップは `describe()` を、ページは `render()` を呼ぶ。

## buildGoogleSignIn <!-- nextjs:app/_oidc-provider/features/google-login/sign-in.ts#buildGoogleSignIn -->

<!-- 自動要約: app/_oidc-provider/features/google-login/login-method.tsx から移した / 宣言を `buildGoogleSignIn(input)` から `buildGoogleSignIn(deps, transactionId, transaction)` に変えた / 処理 `const { config } = deps`: `transactionId, transaction,` を消した / 処理 `const { config } = deps`: `, stores` を消した / 処理 `const { config } = deps`: `input` を `deps` に変えた / `issueGoogleLoginNonce()` の呼び出し を足した -->
<!-- 届く先: なし -->
`login-method.tsx`（描画）から、Hono と同じ内容の共有の `sign-in.ts` に移した。設定と nonce のストアを、引数の `config` と `stores` の代わりに依存から読む。nonce のストアは google-login の機能の `context` のフックが入れたもので、今まで `stores.upstreamLoginStore` からその場で作っていたものと同じレコードを読み書きする。組み立てる属性と nonce の有効期限は変わらない。

## renderLoginMethods <!-- nextjs:app/login/page.tsx#renderLoginMethods -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`describe-login-screen` のステップが返した各ログイン方法の表示内容を、同じ `id` の方法の `render()` で描く。並びは変えない。今まで各方法の `render()` が表示内容の組み立てと描画を一度にしていたものを、Hono の `page.tsx` の `renderLoginMethods()` と同じく描画だけにした。

## transactionReferenceOfPage <!-- nextjs:app/login/request.ts#transactionReferenceOfPage -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
ページの `headers()` と `searchParams` から、`[load-transaction]` のステップの入力（トランザクションの Cookie と、URL の `transaction_id` の一覧）を取り出すマッパー。ページは `Request` を持たないので、Route Handler の `transactionReferenceOf()` の代わりに使う。`transaction_id` が二つ以上あれば一覧のまま渡すので、今までどおり照合に失敗して 404 になる。

## POST <!-- nextjs:app/login/submit/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined`: `!user` を `deps === undefined` に変えた / `return signingKeysUnavailable()` を足した / ステップ「Keep the transaction ID when retrying the same form.」 を消した / `return submitLogin(deps, request)` を足した / ステップ「Check the browser's origin before loading any transaction.」 を消した -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`submitLogin()` に渡す。署名鍵を読み込めないときは、フォームを読む前に 503 の `server_error`（`signingKeysUnavailable()`）で応答する。今までは鍵を読まずに続けていた。鍵を読み込んでから応答するのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## restoreResponseMode <!-- hono:oidc-provider/endpoints/authorize/response-mode.ts#restoreResponseMode -->

<!-- 自動要約: 宣言を `restoreResponseMode(c, transaction)` から `restoreResponseMode(deps, transaction)` に変えた / `return handler.restore(deps, { name, clientId, is…`: 引数 `deps` を足した / `return handler.restore(deps, { name, clientId, is…`: 引数 `{ name, clientId: transaction.clientId,…` を足した / `return handler.restore(deps, { name, clientId, is…`: 引数 `c` を消した / `return handler.restore(deps, { name, clientId, is…`: 引数 `{ name, clientId: transaction.clientId,…` を消した / `handler.restore()` の呼び出し: 引数 `deps` を足した -->
<!-- 届く先: hono:consent -->
保存したトランザクションのレスポンスモードを、リクエストコンテキスト `c` の代わりに依存から戻す。機能のレスポンスモードの `restore()`（`AuthorizationResponseModeHandler`）にも依存を渡し、`issuer` は依存の `config`（同じオブジェクト）から読む。jarm のモードが署名に使う鍵は、依存の `signingKeys` から選ぶ。同意画面のステップが依存だけで動くようにするためで、戻すモードと、有効でない機能のモードを戻そうとしたときに投げるエラーは変わらない。

## prepareConsent <!-- hono:oidc-provider/endpoints/consent/pipeline.ts#prepareConsent -->

<!-- 自動要約: 宣言を `prepareConsent(c)` から `prepareConsent(deps, request)` に変えた / `loadTransaction()` の呼び出し: 引数 `deps` を足した / `loadTransaction()` の呼び出し: 引数 `transactionReferenceOf(request)` を足した / `loadTransaction()` の呼び出し: 引数 `c` を消した / `transactionReferenceOf()` の呼び出し を足した / `return describeConsentScreen(deps, transactionId,…`: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:consent -->
GET `/consent` のブロックを、リクエストコンテキスト `c` の代わりに、依存と Web 標準の `Request` を受け取る形にした。`page.tsx` が `dependenciesOf(c)` と `c.req.raw` を渡す。`[load-transaction]` のブロックは、トランザクションの Cookie と URL の `transaction_id` をマッパー（`transactionReferenceOf()`）で取り出してステップに渡す。ブロックの並びと返す結果は変わらない。

## submitConsent <!-- hono:oidc-provider/endpoints/consent/pipeline.ts#submitConsent -->

<!-- 自動要約: 宣言を `submitConsent(c, input)` から `submitConsent(deps, request, input)` に変えた / `rejectCrossOriginFormPost()` の呼び出し: 引数 `deps` を足した / `rejectCrossOriginFormPost()` の呼び出し: 引数 `formPostOriginOf(request)` を足した / `rejectCrossOriginFormPost()` の呼び出し: 引数 `c` を消した / `formPostOriginOf()` の呼び出し を足した / `loadTransaction()` の呼び出し: 引数 `deps` を足した -->
<!-- 届く先: hono:consent -->
POST `/consent` のブロックを、依存と `Request`、`page.tsx` が読んだフォームの値（`ConsentSubmission`）を受け取る形にした。フォームは今までどおり `page.tsx` がルーターのボディの解析で読み、ブロックはヘッダーと URL の値だけをマッパー（`formPostOriginOf()`、`transactionReferenceOf()`）で取り出す。認可レスポンスに入れる `issuer` は、依存の `config`（同じオブジェクト）から読む。
implicit-flow と hybrid-flow の機能のブロックにも、同じ依存を渡す。ステップの順、拒否する条件とそのエラー、返す結果は変わらない。

## formPostOriginOf <!-- hono:oidc-provider/endpoints/consent/request.ts#formPostOriginOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:consent -->
`[reject-cross-origin-post]` のブロックで、今までステップが `c.req.header()` で読んでいた `Origin` と `Sec-Fetch-Site` のヘッダーを取り出す。ないヘッダーは、今までと同じく `null` にする。ボディは読まない。ログイン画面の同じ名前のマッパーと同じ内容で、同意のエンドポイントの隣に置いた。

## transactionReferenceOf <!-- hono:oidc-provider/endpoints/consent/request.ts#transactionReferenceOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:consent -->
`[load-transaction]` のブロックで、今までステップが読んでいたトランザクションの Cookie（`Cookie` ヘッダー）と、URL の `transaction_id` を取り出す。`transaction_id` は選ばずにすべて返し、一つだけで空でないときに照合に使う判定は、ステップの `urlTransactionIdOf()` がする。マッパーは値を取り出すだけで、core の関数を呼ばないためである。ボディは読まない。

## transactionErrorOutcome <!-- hono:oidc-provider/endpoints/consent/screen.ts#transactionErrorOutcome -->

<!-- 自動要約: `ConsentError.statusCode` の実装: `code:` を足した / `ConsentError.statusCode` の実装: `.code, error` を足した / JSDoc を変えた -->
<!-- 届く先: hono:consent -->
同意のエラー（`ConsentError`）に、トランザクションのエラーのコード（`error.code`）を `code` として足した。ログインのエラー（`LoginError`）と同じ形で、同じステップを呼ぶ Next.js の同意画面が、このコードで OP のエラーページ（`/oidc-error?error=…`）へリダイレクトできるようにするためである。Hono、Express、Fastify のエラー画面は今までどおり `error`（説明）と `statusCode` で描くので、応答は変わらない。

## buildConsentRedirect <!-- hono:oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect -->

<!-- 自動要約: 宣言を `buildConsentRedirect(c, transaction, redirectUri, parameters, issuer)` から `buildConsentRedirect(deps, transaction, redirectUri, parameters, issuer)` に変えた / `restoreResponseMode()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:consent -->
保存したレスポンスモードを戻す `restoreResponseMode()` に、リクエストコンテキストの代わりに依存を渡す。組み立てる認可レスポンス（パラメータ、`iss`、トランザクションの Cookie を消す `Set-Cookie`）は変わらない。

## denyAuthorizationRequest <!-- hono:oidc-provider/endpoints/consent/steps/deny-authorization.ts#denyAuthorizationRequest -->

<!-- 自動要約: 宣言を `denyAuthorizationRequest(c, transactionId, transaction, issuer)` から `denyAuthorizationRequest(deps, transactionId, transaction, issuer)` に変えた / `transactionStore.delete()` を `deps.transactionStore.delete()` に置き換えた / `authSessionStore.delete()` を `deps.authSessionStore.delete()` に置き換えた / `return buildConsentRedirect(deps, transaction, …)`: 引数の `c` を `deps` に変えた / `buildConsentRedirect()` の呼び出し: 引数の `c` を `deps` に変えた / 処理 `const transactionStore = c.get('transactionStore')` を消した -->
<!-- 届く先: hono:consent -->
トランザクションと認証セッションのストアを、依存の `transactionStore` と `authSessionStore`（同じオブジェクト）から読み、`buildConsentRedirect()` に同じ依存を渡す。消すものと、返す `access_denied` の認可レスポンスは変わらない。

## describeConsentScreen <!-- hono:oidc-provider/endpoints/consent/steps/describe-consent-screen.ts#describeConsentScreen -->

<!-- 自動要約: 宣言を `describeConsentScreen(c, transactionId, transaction)` から `describeConsentScreen(deps, transactionId, transaction)` に変えた / `authSessionStore.get()` を `deps.authSessionStore.get()` に置き換えた / `return { kind, transactionId, csrfToken, scopes, …`: 式を書き換えた / `resolveClientDisplay()` の呼び出し: 引数 `deps.clientResolver` を足した / `resolveClientDisplay()` の呼び出し: 引数 `deps.config` を足した / `resolveClientDisplay()` の呼び出し: 引数 `c.get('clientResolver')` を消した -->
<!-- 届く先: hono:consent -->
認証セッションのストアと、クライアントの表示を解決する `clientResolver` と `config` を、依存（同じオブジェクト）から読む。絞り込むスコープと、返す同意画面の内容は変わらない。

## issueConsentedAuthorizationCode <!-- hono:oidc-provider/endpoints/consent/steps/issue-authorization-code.ts#issueConsentedAuthorizationCode -->

<!-- 自動要約: 宣言を `issueConsentedAuthorizationCode(c, transactionId, transaction, session)` から `issueConsentedAuthorizationCode(deps, transactionId, transaction, session)` に変えた / `completeAuthTransaction()` の呼び出し: 引数の `deps.` を足した / `createAuthorizationCode()` の呼び出し: 引数の `deps.` を足した / `authCodeStore.set()` を `deps.authCodeStore.set()` に置き換えた / 処理 `const config = c.get('config')` を消した / 処理 `const transactionStore = c.get('transactionStore')` を消した -->
<!-- 届く先: hono:consent -->
設定と、トランザクションと認可コードのストアを、依存の `config`、`transactionStore`、`authCodeStore`（同じオブジェクト）から読む。作る認可コードと保存する値（`cnf` を含む）は変わらない。

## loadTransaction <!-- hono:oidc-provider/endpoints/consent/steps/load-transaction.ts#loadTransaction -->

<!-- 自動要約: 宣言を `loadTransaction(c, submittedTransactionIds)` から `loadTransaction(deps, reference, submittedTransactionIds)` に変えた / `parseTransactionId()` の呼び出し: 引数の 式を書き換えた / `return { kind, code, error, statusCode }`: `code: AuthTransactionErrorCode.InvalidT…` を足した / `validateTransactionId()` の呼び出し: 引数の `getTransactionIdFromUrl` を `urlTransactionIdOf` に変えた / `validateTransactionId()` の呼び出し: 引数の `c.req` を `reference` に変えた / `validateTransactionId()` の呼び出し: 引数の `url` を `urlTransactionIds` に変えた -->
<!-- 届く先: hono:consent -->
トランザクションのストアを依存から読み、トランザクションの Cookie と URL の `transaction_id` を、マッパー（`transactionReferenceOf()`）が取り出した値で受け取る。ログイン画面の同じ名前のステップと同じ形である。
URL の `transaction_id` は、今まで core の `getTransactionIdFromUrl()` で URL から読んでいた。取り出した値の一覧から同じ規則（一つだけで空でないときに限る）で選ぶ `urlTransactionIdOf()` に代わったので、`getTransactionIdFromUrl()` はこの根から届かなくなる。照合と、拒否するときのエラーは変わらない。
Cookie が無いときのエラーには、ID が一致しないときと同じコード `invalid_transaction_binding` を付けた。Next.js の同意画面がエラーページへのリダイレクトにコードを使うためで、Hono などの画面とステータスは変わらない。

## urlTransactionIdOf <!-- hono:oidc-provider/endpoints/consent/steps/load-transaction.ts#urlTransactionIdOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:consent -->
URL の `transaction_id` の値の一覧から、照合に使う値を選ぶ。一つだけで空でないときはその値を、ないとき、空のとき、繰り返されたときは `undefined` を返す。今まで使っていた core の `getTransactionIdFromUrl()` と同じ規則である。`undefined` は Cookie の ID と一致しないので、どの場合も今までと同じく 400 のエラーになる。

<!-- 関連するテスト（9）: should render the client, the scopes and the csrf_token of the transaction / should forbid caches from storing the form / should answer the error page with 400 when the browser is in no transaction / should redirect to the client with the code and iss and clear the transaction cookie / should redirect to the client with access_denied when the End-User denies / should answer 400 on the OP for an unknown decision / should answer 400 on the OP when no End-User signed in for the transaction / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 応答は変わらないので、同意画面のテストは移す前と同じ応答を返すことの確かめに使う。URL の規則そのものは、ステップを直接呼ぶ `load-transaction.test.ts` に足したテスト（should answer 400 when the URL has %s）で確かめる。

## recordConsentDecision <!-- hono:oidc-provider/endpoints/consent/steps/record-consent.ts#recordConsentDecision -->

<!-- 自動要約: 宣言を `recordConsentDecision(c, transactionId, transaction, session, grant, grantedSco…` から `recordConsentDecision(deps, transactionId, transaction, session, grant, granted…` に変えた / `consentResolver.recordConsent?.()` を `deps.consentResolver.recordConsent?.()` に置き換えた / `await consentResolver.recordGrant()` の呼び出し を `await deps.consentResolver.recordGrant()` の呼び出し に置き換えた / `authSessionStore.delete()` を `deps.authSessionStore.delete()` に置き換えた / 処理 `const authSessionStore = c.get('authSessionStore')` を消した / 処理 `const consentResolver = c.get('consentResolver')` を消した -->
<!-- 届く先: hono:consent -->
同意の記録と認証セッションのストアを、依存の `consentResolver` と `authSessionStore`（同じオブジェクト）から読む。記録する同意とグラント、消す引き継ぎは変わらない。

## rejectCrossOriginFormPost <!-- hono:oidc-provider/endpoints/consent/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost -->

<!-- 自動要約: 宣言を `rejectCrossOriginFormPost(c)` から `rejectCrossOriginFormPost(deps, input)` に変えた / `isSameOriginFormPost()` の呼び出し: 引数 `input` を足した / `isSameOriginFormPost()` の呼び出し: 引数 `deps.config.issuer` を足した / `isSameOriginFormPost()` の呼び出し: 引数 `{ origin: c.req.header('Origin') ?? nul…` を消した / `isSameOriginFormPost()` の呼び出し: 引数 `c.get('config').issuer` を消した / `return sameOrigin ? undefined : { kind, code, err…`: `code: CROSS_ORIGIN_FORM_POST_ERROR,` を足した -->
<!-- 届く先: hono:consent -->
`Origin` と `Sec-Fetch-Site` を、マッパー（`formPostOriginOf()`）が取り出した値で受け取り、比べる `issuer` を依存の `config`（同じオブジェクト）から読む。判定（`isSameOriginFormPost()`）と、403 のエラーは変わらない。
拒否するときのエラーには、コード `cross_origin_request`（`cookies.ts` の `CROSS_ORIGIN_FORM_POST_ERROR`）も入れた。Next.js の同意画面がこのコードで OP のエラーページへリダイレクトするためで、Hono などの画面に出す説明と 403 は変わらない。

## requireAuthenticatedSubject <!-- hono:oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject -->

<!-- 自動要約: 宣言を `requireAuthenticatedSubject(c, transactionId)` から `requireAuthenticatedSubject(deps, transactionId)` に変えた / `return (await deps.authSessionStore.get(transacti…`: `deps.` を足した / `authSessionStore.get()` を `deps.authSessionStore.get()` に置き換えた / 処理 `const authSessionStore = c.get('authSessionStore')` を消した -->
<!-- 届く先: hono:consent -->
認証セッションのストアを、依存の `authSessionStore`（同じオブジェクト）から読む。返すサブジェクトと、ないときの `undefined` は変わらない。

## issueHybridConsentResponse <!-- hono:oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

<!-- 自動要約: 宣言を `issueHybridConsentResponse(c, input)` から `issueHybridConsentResponse(deps, input)` に変えた / 条件 `restoreResponseMode(deps, transaction as ResponseModeTransa…`: `c` を `deps` に変えた / `restoreResponseMode()` の呼び出し: 引数の `c` を `deps` に変えた / `completeAuthTransaction()` の呼び出し: 引数の 式を書き換えた / `issueHybridTokens()` の呼び出し: 引数の `c` を `deps` に変えた / `await recordConsentDecision()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:consent -->
同意画面の hybrid-flow のブロックを、リクエストコンテキストの代わりに依存を受け取る形にした。トランザクションのストアを依存から読み、レスポンスモードを戻す `restoreResponseMode()`、認可コードとトークンを発行する `issueHybridTokens()`、同意を記録する `recordConsentDecision()` に同じ依存を渡す。発行するものと、返す認可レスポンスは変わらない。

<!-- 関連するテスト（21）: should return undefined and keep the transaction of response_type=code and of id_token / should redirect with the code, the tokens, the state and iss in the fragment and clear the transaction cookie / should issue an ID Token for alice with the nonce of the request and c_hash for response_type=code id_token / should post the code and the tokens when the request asked for response_mode=form_post / should answer in the fragment when the transaction stores no response mode / should finish the transaction and discard the login hand-off / should record the consent and the grant of the code and the access token / should store the code for the session of the login step / should carry the cnf of the transaction into the code / should store a code without cnf for a transaction that is not bound ほか 11。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: このブロックを直接呼ぶテストは、共通の準備（`approve()`）で依存を渡すよう直した。返す認可レスポンスと保存するものは変わらないので、各テストの期待は変えない。

## issueHybridIdToken <!-- hono:oidc-provider/features/hybrid-flow/tokens.ts#issueHybridIdToken -->

<!-- 自動要約: 宣言を `issueHybridIdToken(c, input)` から `issueHybridIdToken(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / 条件 `responseParams.claims?.id_token !== undefined`: `c` を `deps` に変えた / 条件 `responseParams.claims?.id_token !== undefined`: `get('userClaimsResolver')` を `userClaimsResolver` に変えた / `deps.userClaimsResolver.findUserClaims()` の呼び出し: 式を書き換えた -->
<!-- 届く先: hono:consent -->
設定とユーザーのクレームを、依存の `config` と `userClaimsResolver`（同じオブジェクト）から読む。ID トークンのクレーム（`c_hash`、`at_hash`、`nonce` など）と署名は変わらない。

<!-- 関連するテスト（9）: should render the client, the scopes and the csrf_token of the transaction / should forbid caches from storing the form / should answer the error page with 400 when the browser is in no transaction / should redirect to the client with the code and iss and clear the transaction cookie / should redirect to the client with access_denied when the End-User denies / should answer 400 on the OP for an unknown decision / should answer 400 on the OP when no End-User signed in for the transaction / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 返す ID トークンは変わらないので、`tokens.test.ts` の `issueHybridTokens()` のテスト（依存を渡す形に直した）と同意画面のテストが、移す前と同じ ID トークンを返すことを確かめる。

## issueHybridTokens <!-- hono:oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens -->

<!-- 自動要約: 宣言を `issueHybridTokens(c, input)` から `issueHybridTokens(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / 処理 `const signingKey = deps.signingKeys[0]`: `c` を `deps` に変えた / 処理 `const signingKey = deps.signingKeys[0]`: `get('signingKeys')` を `signingKeys` に変えた / 条件 `responseTypeIncludes(responseType, 'id_token')`: `c` を `deps` に変えた / `selectImplicitSigningKeys()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:consent -->
署名鍵、設定、認可コードのストアを依存から読み、署名鍵の選択、`acr` と `amr` の決定、アクセストークンと ID トークンの発行に同じ依存を渡す。使う分を `HybridTokenDependencies` にまとめた。同意画面のブロックと、`/authorize` がこの機能で応答するとき（`response-type.ts` は `dependenciesOf(c)` で依存を取り出す）の両方から呼ぶ。発行する認可コードとトークン、保存する値は変わらない。

## issueImplicitConsentResponse <!-- hono:oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

<!-- 自動要約: 宣言を `issueImplicitConsentResponse(c, input)` から `issueImplicitConsentResponse(deps, input)` に変えた / `implicitResponseModeOf()` の呼び出し: 引数の `c` を `deps` に変えた / `restoreResponseMode()` の呼び出し: 引数の `c` を `deps` に変えた / `completeAuthTransaction()` の呼び出し: 引数の 式を書き換えた / `issueImplicitTokens()` の呼び出し: 引数の `c` を `deps` に変えた / `await recordConsentDecision()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:consent -->
同意画面の implicit-flow のブロックを、リクエストコンテキストの代わりに依存を受け取る形にした。トランザクションのストアを依存から読み、レスポンスモードを戻す `restoreResponseMode()`、トークンを発行する `issueImplicitTokens()`、同意を記録する `recordConsentDecision()` に同じ依存を渡す。発行するトークンと、返す認可レスポンスは変わらない。

<!-- 関連するテスト（18）: should return undefined and keep the transaction of response_type=code / should redirect with the tokens, the state and iss in the fragment and clear the transaction cookie / should issue an ID Token for alice with the nonce of the request / should post the tokens when the request asked for response_mode=form_post / should answer in the fragment when the transaction stores no response mode / should finish the transaction and discard the login hand-off / should record the consent and the grant of the access token / should issue the tokens for the scopes the End-User may be granted / should answer server_error in the fragment, recording no consent, when no ID Token signing key has the registered alg / should render the client, the scopes and the csrf_token of the transaction ほか 8。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: このブロックを直接呼ぶテストは、共通の準備（`approve()`）で依存を渡すよう直した。返す認可レスポンスと保存するものは変わらないので、各テストの期待は変えない。

## issueImplicitAccessToken <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#issueImplicitAccessToken -->

<!-- 自動要約: 宣言を `issueImplicitAccessToken(c, input)` から `issueImplicitAccessToken(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / `await deps.accessTokenStore.set()` の呼び出し: `c` を `deps` に変えた / `await deps.accessTokenStore.set()` の呼び出し: `get('accessTokenStore')` を `accessTokenStore` に変えた -->
<!-- 届く先: hono:consent -->
設定とアクセストークンのストアを、依存の `config` と `accessTokenStore`（同じオブジェクト）から読む。アクセストークンの形式と中身、保存するレコードは変わらない。

<!-- 関連するテスト（9）: should render the client, the scopes and the csrf_token of the transaction / should forbid caches from storing the form / should answer the error page with 400 when the browser is in no transaction / should redirect to the client with the code and iss and clear the transaction cookie / should redirect to the client with access_denied when the End-User denies / should answer 400 on the OP for an unknown decision / should answer 400 on the OP when no End-User signed in for the transaction / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 発行するアクセストークンと保存するレコードは変わらないので、`tokens.test.ts` の `issueImplicitTokens()` と `issueHybridTokens()` のテスト（依存を渡す形に直した）と同意画面のテストが、移す前と同じ値を返すことを確かめる。

## issueImplicitTokens <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens -->

<!-- 自動要約: 宣言を `issueImplicitTokens(c, input)` から `issueImplicitTokens(deps, input)` に変えた / 処理 `const config = deps.config`: 式を書き換えた / `selectImplicitSigningKeys()` の呼び出し: 引数の `c` を `deps` に変えた / `resolveImplicitAcrAmr()` の呼び出し: 引数の `c` を `deps` に変えた / 条件 `responseTypeIncludes(responseType, 'token')`: `c` を `deps` に変えた / `issueImplicitAccessToken()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:consent -->
設定、ユーザーのクレーム、トランザクションのストアを依存から読み、署名鍵の選択、`acr` と `amr` の決定、アクセストークンの発行に同じ依存を渡す。使う分を `ImplicitTokenDependencies` にまとめた。同意画面のブロックと、`/authorize` がこの機能で応答するとき（`response-type.ts` は `dependenciesOf(c)` で依存を取り出す）の両方から呼ぶ。発行するトークンと保存する値は変わらない。

## resolveImplicitAcrAmr <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#resolveImplicitAcrAmr -->

<!-- 自動要約: 宣言を `resolveImplicitAcrAmr(c, input)` から `resolveImplicitAcrAmr(deps, input)` に変えた / 処理 `const acrResolver = deps.acrResolver`: 式を書き換えた -->
<!-- 届く先: hono:consent -->
`acrResolver` を依存から読む。依存の `acrResolver` は任意の値なので、無いときに要求された値の先頭を `acr` にする振る舞いは変わらない。

<!-- 関連するテスト（9）: should render the client, the scopes and the csrf_token of the transaction / should forbid caches from storing the form / should answer the error page with 400 when the browser is in no transaction / should redirect to the client with the code and iss and clear the transaction cookie / should redirect to the client with access_denied when the End-User denies / should answer 400 on the OP for an unknown decision / should answer 400 on the OP when no End-User signed in for the transaction / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 決める `acr` と `amr` は変わらないので、`tokens.test.ts` の `acrResolver` を使うテストと同意画面のテストが、移す前と同じ値を返すことを確かめる。

## selectImplicitSigningKeys <!-- hono:oidc-provider/features/implicit-flow/tokens.ts#selectImplicitSigningKeys -->

<!-- 自動要約: 宣言を `selectImplicitSigningKeys(c, responseParams)` から `selectImplicitSigningKeys(deps, responseParams)` に変えた / 処理 `const signingKey = deps.signingKeys[0]`: `c` を `deps` に変えた / 処理 `const signingKey = deps.signingKeys[0]`: `get('signingKeys')` を `signingKeys` に変えた / `()` の呼び出し: `c` を `deps` に変えた / `()` の呼び出し: `get('clientResolver')` を `clientResolver` に変えた / `selectSigningKeyByAlg()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: hono:consent -->
汎用の署名鍵、ID トークンの署名鍵、クライアントを、依存の `signingKeys`、`idTokenSigningKeys`、`clientResolver`（同じオブジェクト）から読む。依存の組み立てが ID トークンの署名鍵を必ず配列で入れるので、`?? []` は外した。選ぶ鍵と、その `alg` の鍵がないときの `server_error` は変わらない。

<!-- 関連するテスト（9）: should render the client, the scopes and the csrf_token of the transaction / should forbid caches from storing the form / should answer the error page with 400 when the browser is in no transaction / should redirect to the client with the code and iss and clear the transaction cookie / should redirect to the client with access_denied when the End-User denies / should answer 400 on the OP for an unknown decision / should answer 400 on the OP when no End-User signed in for the transaction / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 選ぶ鍵とエラーは変わらないので、`tokens.test.ts` の署名鍵のテスト（登録した `alg` の鍵がないときの `server_error` を含む）と同意画面のテストが、移す前と同じ結果を返すことを確かめる。

## selectJarmSigningKey <!-- hono:oidc-provider/features/jarm/response-mode.ts#selectJarmSigningKey -->

<!-- 自動要約: 宣言を `selectJarmSigningKey(c)` から `selectJarmSigningKey(deps)` に変えた / `return selectSigningKeyByAlg(deps.signingKeys, 'R…`: 引数の `jarmSigningKeys` を `deps.signingKeys` に変えた / `selectSigningKeyByAlg()` の呼び出し: 引数の `jarmSigningKeys` を `deps.signingKeys` に変えた / 処理 `const jarmSigningKeys = (c.get('signingKeys')) ??…` を消した -->
<!-- 届く先: hono:authorize -->
RS256 の鍵を、リクエストコンテキストの `signingKeys` の代わりに、依存の `signingKeys`（同じ配列）から選ぶ。依存の組み立てが署名鍵を必ず配列で入れるので、`?? []` は外した。選ぶ鍵と、RS256 の鍵がないときに投げるエラーは変わらない。

## plainQueryResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/response-mode.ts#plainQueryResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のファイルにある関数。同意の判断が、レスポンスモードを保存していないトランザクションに返す認可レスポンス（パラメータと `iss` をリダイレクト URI のクエリに付けたリダイレクト）を作る。今まで `app/authorize/response-mode.ts` の `authorizationResponseOf()` が作っていたものと同じだが、Hono と同じく、値が空文字列のパラメータも入れない（今までは `undefined` だけを除いていた）。`/authorize` も、共有のステップ（`outcome.ts` の `buildSuccessResponse()` と `buildErrorResponse()`）を通して、この関数でクエリの認可レスポンスを作る。そのため、空の `state`（`state=`）を送ったリクエストには、`state` を付けずに応答するようになる。値の無いパラメータは送られなかったものとして扱う（RFC 6749 §3.1）。

## restoreResponseMode <!-- nextjs:app/_oidc-provider/endpoints/authorize/response-mode.ts#restoreResponseMode -->

<!-- 自動要約: app/authorize/response-mode.ts から移した / 宣言を `restoreResponseMode(transaction, input)` から `restoreResponseMode(deps, transaction)` に変えた / `return handler.restore(deps, { name, clientId, is…`: 引数 `deps` を足した / `return handler.restore(deps, { name, clientId, is…`: 引数 `{ name, clientId: transaction.clientId,…` を足した / `return handler.restore(deps, { name, clientId, is…`: 引数 `{ name, clientId: transaction.clientId,…` を消した / `handler.restore()` の呼び出し を `handler.restore()` の呼び出し に置き換えた -->
<!-- 届く先: nextjs:consent -->
`app/authorize/response-mode.ts` から、Hono と同じ内容の共有のファイルに移した。機能のレスポンスモードの `restore()`（`AuthorizationResponseModeHandler`）には、署名鍵を読み込む関数の代わりに依存を渡し、モードを同期で戻させる。鍵は依存の組み立て（`provider.ts` の `dependencies()`）が先に読み込むので、鍵を読めないときは、何かを記録する前にエンドポイントが 503 で止まる。そのため、記録の前にモードを戻しておくための `[restore-response-mode]` のブロックは、Hono の並びに合わせて消した。
モードを戻すのは応答を作るステップ（`build-authorization-response`、implicit-flow と hybrid-flow のステップ）になる。トランザクションが残っている間に機能を無効にしたときと、JARM で RS256 の鍵が無いときは、Hono と同じく例外になる（今まではエラーページへのリダイレクトだった）。どちらも設定の誤りで、承認の後なら認可コードと同意を記録した後に止まる。

## formPostOriginOf <!-- nextjs:app/_oidc-provider/endpoints/consent/request.ts#formPostOriginOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のマッパー。同意の判断の送信先の `[reject-cross-origin-post]` のブロックに、`Request` の `Origin` と `Sec-Fetch-Site` を渡す。今まで `route.ts` がその場で読んでいたヘッダーと同じで、フォームを読む前に送信元を確かめる順番も変わらない。

## transactionReferenceOf <!-- nextjs:app/_oidc-provider/endpoints/consent/request.ts#transactionReferenceOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のマッパー。同意の判断の送信先の `[load-transaction]` のブロックに、トランザクションの Cookie と、URL の `transaction_id` の一覧を渡す。今まで `route.ts` が `parseTransactionId()` と `getTransactionIdFromUrl()` に渡していた値と同じで、URL の値を照合に使う規則は `loadTransaction()` が持つ。

## transactionErrorOutcome <!-- nextjs:app/_oidc-provider/endpoints/consent/screen.ts#transactionErrorOutcome -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のファイルにある関数。トランザクションのエラー（core の `AuthTransactionError`）を、コード（`code`）と説明を持つ同意のエラー（`ConsentError`）にする。Next.js の送信先は、このコードと説明で OP のエラーページ（`/oidc-error`）へ 303 でリダイレクトする（`redirectToErrorPageFor()`）。コードは今までと同じで、トランザクションが無いか期限切れのときの説明が、今までの Next.js だけの文言から core の文言（Hono と同じ）に変わる。

## buildConsentRedirect <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[build-authorization-response]` のブロックと拒否のステップが呼び、保存したレスポンスモード（JARM、`form_post` など）か、クエリで認可レスポンスを作り、トランザクションの Cookie を消す `Set-Cookie` を添えた結果を返す。今まで `route.ts` が `authorizationResponseOf()` で作っていた応答と同じで、送信先はその結果を `respondToClient()`（`_oidc-provider/http.ts`）で HTTP の応答にする。

## denyAuthorizationRequest <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/deny-authorization.ts#denyAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[deny-authorization]` のブロックが呼び、トランザクションとログインの引き継ぎ（認証セッション）を消し、`access_denied` と `state` の認可レスポンスを返す。今まで `route.ts` の同じブロックが書いていた処理と同じである。

## issueConsentedAuthorizationCode <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/issue-authorization-code.ts#issueConsentedAuthorizationCode -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[issue-authorization-code]` のブロックが呼び、トランザクションを終えてから、エンドユーザーに許可できるスコープ（`resolveGrantableScopes()`）で認可コードを発行して保存する。トランザクションが束縛の確認（`cnf`、RFC 9449 §10）を持てば、認可コードのレコードに入れる。今まで `route.ts` の同じブロックが書いていた処理と同じである。

## loadTransaction <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/load-transaction.ts#loadTransaction -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。同意画面と送信先の、両方の `[load-transaction]` のブロックが呼ぶ。Cookie、URL、フォームの `transaction_id` が同じトランザクションを指すときだけ読み込み、そうでなければエラーを返す。ページはそのエラーで今までどおり `notFound()`（404）を、送信先は OP のエラーページへの 303 を返す。
エラーのコードは今までと同じである。送信先のエラーページの説明は、Cookie が無いとき、トランザクションが無いとき、期限切れのときに、Hono と同じ文言になる。

## urlTransactionIdOf <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/load-transaction.ts#urlTransactionIdOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有の関数。URL の `transaction_id` の値の一覧から、照合に使う値を選ぶ。一つだけで空でないときはその値を、ないとき、空のとき、繰り返されたときは `undefined` を返す。今まで使っていた core の `getTransactionIdFromUrl()` と同じ規則で、`undefined` は Cookie の ID と一致しないものとして扱うので、同意画面の 404 と送信先のエラーページは今までどおりである。

## recordConsentDecision <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/record-consent.ts#recordConsentDecision -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[record-consent]` のブロックと、implicit-flow と hybrid-flow のステップが呼び、`consentResolver` を通して同意とグラントを記録し、ログインの引き継ぎ（認証セッション）を消す。今まで `route.ts` の同じブロックと、機能の `consent.ts` が書いていた処理と同じである。

## rejectCrossOriginFormPost <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[reject-cross-origin-post]` のブロックが呼び、`Sec-Fetch-Site` と `Origin` で別オリジンからのフォームを見分けて `cross_origin_request` のエラーを返す。判定は今までと同じ `isSameOriginFormPost()` で、送信先は今までどおり、フォームを読む前に OP のエラーページへ 303 でリダイレクトする。

## requireAuthenticatedSubject <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[require-authenticated-subject]` のブロックが呼び、ログインのステップが保存した認証セッションを返す。見つからなければ送信先が結果を `session_missing` にし、今までどおりログイン画面へ 303 でリダイレクトする。

## validateConsentCsrfToken <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/validate-csrf-token.ts#validateConsentCsrfToken -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[validate-csrf-token]` のブロックが呼び、フォームの `csrf_token` をトランザクションの値と比べる。一致しないときのエラーのコードと説明は core のもので、今までと同じである。送信先は今までどおり OP のエラーページへ 303 でリダイレクトする。

## validateConsentDecision <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/validate-decision.ts#validateConsentDecision -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
Hono と同じ内容の共有のステップ。`[validate-decision]` のブロックが呼び、`action` が `approve` でなければ `invalid_decision` を返す。送信先はそれを今までと同じ `invalid_request` と説明で、OP のエラーページへの 303 にする。共有のファイルなので、JSDoc は Hono の `views.tsx` のボタンに触れるが、Next.js で値を揃えるのは `consent/page.tsx` の承認ボタンである。

## createFormPostResponseMode <!-- nextjs:app/_oidc-provider/features/form-post-response-mode/response-mode.ts#createFormPostResponseMode -->

<!-- 自動要約: `AuthorizationResponseMode.respond` の実装: `!== undefined` を消した / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
Hono と同じ内容にした。フォームに入れるパラメータから、`undefined` に加えて空文字列の値も除く（Hono と同じ規則）。`/authorize` と同意の判断の両方が `form_post` で返す応答に効くが、今まで空の値のフィールドとして送っていたパラメータが、フォームに入らなくなるだけである。機能のレスポンスモードの `restore()` は、依存を受け取って同期で返す形になる。

## issueHybridConsentResponse <!-- nextjs:app/_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse -->

<!-- 自動要約: app/_oidc-provider/features/hybrid-flow/consent.ts から移した / 宣言を `issueHybridConsentResponse(input)` から `issueHybridConsentResponse(deps, input)` に変えた / 処理 `const { transactionId, transaction, session, issu…`: `, issuer` を足した / 条件 `restoreResponseMode(deps, transaction as ResponseModeTransa…`: `input.responseMode` を `restoreResponseMode(deps, transaction a…` に変えた / 条件 `restoreResponseMode(deps, transaction as ResponseModeTransa…`: `: config.issuer` を消した / `restoreResponseMode()` の呼び出し を足した -->
<!-- 届く先: nextjs:consent -->
`features/hybrid-flow/consent.ts` から、Hono と同じ内容の共有のステップに移した。`[issue-hybrid-response]` のブロックが呼び、依存を受け取って、応答の代わりに結果（`ConsentOutcome`）を返す。レスポンスモードは、今まで `route.ts` が戻して渡していたものを、ステップ自身がトランザクションから戻す。発行する認可コードとトークン、返す認可レスポンスは今までと同じである。署名鍵を読めないときのエラーページへのリダイレクトは、依存の組み立てで先に 503 で止まるので無くなった。

## issueImplicitConsentResponse <!-- nextjs:app/_oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse -->

<!-- 自動要約: app/_oidc-provider/features/implicit-flow/consent.ts から移した / 宣言を `issueImplicitConsentResponse(input)` から `issueImplicitConsentResponse(deps, input)` に変えた / 処理 `const { transactionId, transaction, session, issu…`: `, issuer` を足した / `implicitResponseModeOf()` の呼び出し: 引数 `restoreResponseMode(deps, transaction a…` を足した / `implicitResponseModeOf()` の呼び出し: 引数 `issuer` を足した / `implicitResponseModeOf()` の呼び出し: 引数 `input.responseMode` を消した -->
<!-- 届く先: nextjs:consent -->
`features/implicit-flow/consent.ts` から、Hono と同じ内容の共有のステップに移した。`[issue-implicit-response]` のブロックが呼び、依存を受け取って、応答の代わりに結果（`ConsentOutcome`）を返す。レスポンスモードは、今まで `route.ts` が戻して渡していたものを、ステップ自身がトランザクションから戻す。発行するトークンと、返す認可レスポンスは今までと同じである。署名鍵を読めないときのエラーページへのリダイレクトは、依存の組み立てで先に 503 で止まるので無くなった。

## issueImplicitAccessToken <!-- nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#issueImplicitAccessToken -->

<!-- 自動要約: 宣言を `issueImplicitAccessToken(input)` から `issueImplicitAccessToken(deps, input)` に変えた / 処理 `const config = deps.config` を足した / 条件 `config.accessTokenFormat === 'opaque'` を足した / `stores.accessTokenStore.set()` を `deps.accessTokenStore.set()` に置き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
`tokens.ts` を Hono と同じ内容にした。アクセストークンの形式（`accessTokenFormat`）とストアを、`provider.ts` のモジュール変数の代わりに依存から読む。依存の `config` と `accessTokenStore` は同じオブジェクトなので、発行するアクセストークンは変わらない。

## resolveImplicitAcrAmr <!-- nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#resolveImplicitAcrAmr -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
`tokens.ts` を Hono と同じ内容にしたので、Hono の同じ関数が Next.js にも入った。ID トークンの `acr` と `amr` を、依存の `acrResolver` で決める。今まで Next.js の `issueImplicitTokens()` の中で `provider.ts` のリゾルバを使って決めていた値と同じで、関数に分かれただけである。

## selectImplicitSigningKeys <!-- nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#selectImplicitSigningKeys -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize, nextjs:consent -->
`tokens.ts` を Hono と同じ内容にしたので、Hono の同じ関数が Next.js にも入った。ID トークンとアクセストークンの署名鍵を、呼び出し側が渡していた `keys` の代わりに、依存の `idTokenSigningKeys` と `signingKeys` から選ぶ。依存の鍵は `loadSigningKeys()` と同じ用途ごとの鍵なので、選ぶ鍵は変わらない。

## selectJarmSigningKey <!-- nextjs:app/_oidc-provider/features/jarm/response-mode.ts#selectJarmSigningKey -->

<!-- 自動要約: 宣言を `selectJarmSigningKey(keys)` から `selectJarmSigningKey(deps)` に変えた / `return selectSigningKeyByAlg(deps.signingKeys, 'R…`: 引数の `keys` を `deps` に変えた / `return selectSigningKeyByAlg(deps.signingKeys, 'R…`: 引数の `general` を `signingKeys` に変えた / `selectSigningKeyByAlg()` の呼び出し: 引数の `keys` を `deps` に変えた / `selectSigningKeyByAlg()` の呼び出し: 引数の `general` を `signingKeys` に変えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容にした。RS256 の鍵を、読み込んだ鍵の集合（`keys.general`）の代わりに、依存の `signingKeys`（同じ汎用の鍵）から選ぶ。同意の判断も `/authorize` も依存を渡すので、選ぶ鍵と、RS256 の鍵がないときに投げるエラーは変わらない。

## respondTo <!-- nextjs:app/consent/decision/route.ts#respondTo -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
ステップの結果（`ConsentOutcome`）を、今までと同じ HTTP の応答にする縁の関数。エラーは OP のエラーページへの 303（`redirectToErrorPageFor()`）、判断の値の誤りは今までと同じ `invalid_request` の 303、ログインが済んでいないときはログイン画面への 303、認可レスポンスは `respondToClient()` でクライアントへのリダイレクトか `form_post` のページにする。

## submitConsent <!-- nextjs:app/consent/decision/route.ts#submitConsent -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
同意の判断の送信先のブロックを、Hono のパイプラインと同じ並びとマーカーで、共有のステップを呼ぶ形にした。依存とリクエストを受け取り、ステップの結果を `respondTo()` で今までと同じ応答にする。フォームは、今までどおり送信元を確かめた後に一度だけ読む（`consentSubmissionOf()`）。
`[restore-response-mode]` のブロックは Hono と同じく無くなり、モードは応答を作るステップが戻す。implicit-flow と hybrid-flow のブロックは、`consent.ts` の代わりに機能の `steps/` のステップを呼ぶ。

## consentSubmissionOf <!-- nextjs:app/consent/request.ts#consentSubmissionOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:consent -->
同意のフォームの値を、ステップの入力（`ConsentSubmission`）にする Next.js のマッパー。Hono などでは `page.tsx` がルーターのボディの解析で読む値で、同じ型にそろえる。`transaction_id` は一つだけのときにその値を、無いか二つ以上なら空文字列を返すので、今までどおり照合に失敗する。`csrf_token` と `action` は最初の値で、無ければ空文字列である。

## describeConsentScreen <!-- nextjs:app/_oidc-provider/endpoints/consent/steps/describe-consent-screen.ts#describeConsentScreen -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono と同じ内容の共有のステップ。同意画面の `[describe-consent-screen]` のブロックが呼び、`csrf_token`、クライアントの表示、エンドユーザーに許可できるスコープを返す。今までページが自分で組み立てていた内容と同じである。

## POST <!-- nextjs:app/consent/decision/route.ts#POST -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return submitConsent(deps, request)` を足した / ステップ「別オリジンからのフォーム POST を拒否する」 を消した / ステップ「Cookie が指すトランザクションを読み込む」 を消した -->
<!-- 届く先: なし -->
依存を `dependencies()` で受け取り、`submitConsent()` に渡す。署名鍵を読み込めないときは、フォームを読む前に 503 の `server_error`（`signingKeysUnavailable()`）で応答する。今までは、認可コードの発行は鍵を読まずに続け、鍵を使う応答（implicit-flow、hybrid-flow、JARM）だけがエラーページへリダイレクトしていた。鍵を読み込んでから応答するのは Hono、Express、Fastify の OP と同じで、設計の文書（`apps/map/docs/design-framework-independence.md`）で決めた範囲である。

## transactionReferenceOfPage <!-- nextjs:app/consent/request.ts#transactionReferenceOfPage -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
ページの `headers()` と `searchParams` から、`[load-transaction]` のステップの入力（トランザクションの Cookie と、URL の `transaction_id` の一覧）を取り出すマッパー。ページは `Request` を持たないので、Route Handler の `transactionReferenceOf()` の代わりに使う。`transaction_id` が二つ以上あれば一覧のまま渡すので、今までどおり照合に失敗して 404 になる。

## logout <!-- endpoint:logout -->

<!-- 自動要約: `return respond(c, await processEndSessionRequest(…`: 引数の 式を書き換えた / `dependenciesOf()` の呼び出し を足した（3 箇所） / `endSessionParametersOf()` の呼び出し を足した / `logoutCookiesOf()` の呼び出し を足した（3 箇所） / `processEndSessionRequest()` の呼び出し: 引数 `dependenciesOf(c)` を足した（2 箇所） / `processEndSessionRequest()` の呼び出し: 引数 `endSessionParametersOf(c.req.raw)` を足した -->
<!-- 届く先: hono:logout -->
`/logout` の 3 つのルート（`GET` と `POST /logout`、`POST /logout/approve`）が、ステップにリクエストコンテキスト `c` を渡す代わりに、`dependenciesOf(c)` の依存と、マッパー（`request.ts`）が `c.req.raw` から取り出した値を渡す。`GET` のパラメータは `endSessionParametersOf()` が URL のクエリから、`Cookie` ヘッダーは `logoutCookiesOf()` が取り出す。POST のフォームは、今までどおりルーターのボディの解析で読む。応答は変わらない。

<!-- 関連するテスト（10）: should answer 405 with the methods of a subpath a feature registered / should answer GET without a hint with the confirmation screen and its cookie, keeping the session / should log out at once on a POST with a valid hint of the session user / should answer 302 to the registered post_logout_redirect_uri with state / should answer a forged approval with 400 and the error page, keeping the session / should log out once the browser approves the confirmation screen it was shown / should hand OPTIONS $path to the provider / should hand OPTIONS $path to the provider / should log out through the RP link and return with state, ending SSO / should require an explicit confirmation when no hint is presented。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 応答は変わらないので、`page.tsx` を通すテスト（`page.test.tsx`、API と E2E のテスト）は変えず、移す前と同じ応答を返すことの確かめに使う。ステップに渡す値は、ステップを直接呼ぶテスト（`steps/*.test.ts`）と、マッパーのテスト（`request.test.ts`）で確かめる。

## endSessionParametersOf <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/request.ts#endSessionParametersOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:logout -->
`GET /logout` のパラメータを、今まで `page.tsx` が `new URL(c.req.url).searchParams` で読んでいたのと同じく、URL のクエリから取り出す。値は検証せずにそのまま渡し、解析と判定は今までどおりステップ（`parseEndSessionRequest()`）が行う。

## logoutCookiesOf <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/request.ts#logoutCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:logout -->
今までステップが `c.req.header('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。OP のセッションの Cookie とログアウトの確認の Cookie は、ステップがこのヘッダーから読む。ヘッダーが無いときに `null` を返すのも、今までの `?? null` と同じである。

## approveLogout <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts#approveLogout -->

<!-- 自動要約: 宣言を `approveLogout(c, csrfToken)` から `approveLogout(deps, browser, csrfToken)` に変えた / `parseLogoutConfirmation()` の呼び出し: 引数の 式を書き換えた / `parseSessionId()` の呼び出し: 引数の 式を書き換えた / `browserSessionStore.delete()` を `deps.browserSessionStore.delete()` に置き換えた / 処理 `const browserSessionStore = c.get('browserSession…` を消した / JSDoc を変えた -->
<!-- 届く先: hono:logout -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`browserSessionStore`）と、ブラウザが送った `Cookie` ヘッダー（`logoutCookiesOf()`）、フォームの `csrf_token` を受け取る。Next.js の `/logout/approve` の Route Handler からも同じステップを呼べるようにするためである。確認の照合、削除するセッション、返す結果は変わらない。

## GET <!-- nextjs:app/(rp-initiated-logout)/logout/route.ts#GET -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return respondToLogout(…)`: `endSession()` を `respondToLogout()` に置き換えた / `return respondToLogout(…)`: 引数 `await processEndSessionRequest(deps, en…` を足した / `return respondToLogout(…)`: 引数 `request` を消した -->
<!-- 届く先: nextjs:logout -->
`GET /logout` が、`route.ts` に書いていた `endSession()` の代わりに、Hono などと同じステップ `processEndSessionRequest()` を呼ぶ。依存は `provider.ts` の `dependencies()` から、パラメータと `Cookie` ヘッダーはマッパー（`request.ts`）の `endSessionParametersOf()` と `logoutCookiesOf()` から受け取り、結果は `screens.ts` の `respondToLogout()` が応答にする。署名鍵を読み込めないときは、要求を処理せずに 503 の `server_error` で応答する（今までは `id_token_hint` を検証するときだけ鍵を読み、読めなければ例外を投げていた）。ほかの応答は変わらない。`nextUrl` を読まなくなったので、引数の型を `NextRequest` から Web 標準の `Request` にした。

## POST <!-- nextjs:app/(rp-initiated-logout)/logout/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / 処理 `const parameters = new URLSearchParams()`: 受け取る名前を `params` から `parameters` に変えた / 処理 `parameters.append(name, value)`: `params.append()` を `parameters.append()` に置き換えた / `return respondToLogout(…)`: `endSession()` を `respondToLogout()` に置き換えた / `return respondToLogout(…)`: 引数 `await processEndSessionRequest(deps, pa…` を足した -->
<!-- 届く先: nextjs:logout -->
`POST /logout` も、フォームの値のうち文字列だけを `URLSearchParams` に移してから、GET と同じく `processEndSessionRequest()` を呼び、結果を `respondToLogout()` で応答にする。署名鍵を読み込めないときは、フォームを読む前に 503 の `server_error` で応答する。フォームの読み方と、ほかの応答は変わらない。変数の名前は、ステップの引数と同じ `parameters` にした。

## completedScreen <!-- nextjs:app/(rp-initiated-logout)/logout/screens.ts#completedScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:logout -->
ステップの結果を応答にする `respondToLogout()` だけが呼ぶので、export しなくした。画面の HTML と、付ける Cookie とヘッダーは変わらない。

## confirmationScreen <!-- nextjs:app/(rp-initiated-logout)/logout/screens.ts#confirmationScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:logout -->
`completedScreen()` と同じく、`respondToLogout()` だけが呼ぶので export しなくした。画面の HTML、`csrf_token` の隠しフィールド、付ける Cookie とヘッダーは変わらない。

## respondToLogout <!-- nextjs:app/(rp-initiated-logout)/logout/screens.ts#respondToLogout -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
ステップの結果（`LogoutOutcome`）を HTTP の応答にする。Hono の `page.tsx` の `respond()` に当たり、`/logout` と `/logout/approve` の Route Handler が共有する（`route.ts` は HTTP のメソッドのハンドラーしか export できないので、画面のファイルに置いた）。`invalid_confirmation` は 400 のエラーページ、`confirmation` は確認画面、`redirect` は 302 のリダイレクト、`completed` は完了画面で、どれも今までの Route Handler と同じ応答と `Set-Cookie` を返す。

## endSessionParametersOf <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/request.ts#endSessionParametersOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
Hono などと同じマッパーを `_oidc-provider/` の同じパスに置いた。`GET /logout` のパラメータを、今まで `request.nextUrl.searchParams` で読んでいたのと同じく、URL のクエリから取り出す。

## logoutCookiesOf <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/request.ts#logoutCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
Hono などと同じマッパーを置いた。今まで `endSession()` と `/logout/approve` の Route Handler が `request.headers.get('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。

## processEndSessionRequest <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:logout -->
Hono などと同じステップを `_oidc-provider/` の同じパスに置いた。`route.ts` の `endSession()` と同じ判定（ヒントの検証、セッションとの照合、リダイレクト先の決定、確認の Cookie）をし、応答の代わりに結果（`LogoutOutcome`）を返す。ヒントを検証する鍵の集合は、今までと同じく、依存の `jwksProvider`、無ければ依存の ID トークンの署名鍵から得る。

## POST <!-- nextjs:app/(rp-initiated-logout)/logout/approve/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return respondToLogout(…)`: `completedScreen()` を `respondToLogout()` に置き換えた / `return respondToLogout(…)`: 引数の 式を書き換えた / `completedScreen()` の呼び出し を `logoutCookiesOf()` の呼び出し に置き換えた / `approveLogout()` の呼び出し を足した -->
<!-- 届く先: なし -->
`POST /logout/approve` が、確認の照合とセッションの削除を自分で書く代わりに、Hono などと同じステップ `approveLogout()` を呼び、結果を `respondToLogout()` で応答にする。依存は `dependencies()` から、`Cookie` ヘッダーは `logoutCookiesOf()` から受け取り、`csrf_token` は今までどおりフォームから読む。署名鍵を読み込めないときは、フォームを読む前に 503 の `server_error` で応答する（今までは鍵を読まずに続けていた）。ほかの応答は変わらない。地図は Next.js の `/logout/approve` を logout のエンドポイントの根に含めないので、届く先は出ない。

## approveLogout <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts#approveLogout -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じステップを置いた。`/logout/approve` の Route Handler に書いていた照合と削除と同じことをし、応答の代わりに結果を返す。

## device <!-- endpoint:device -->

<!-- 自動要約: `return respond(…)`: 引数の `c` を `dependenciesOf(c)` に変えた（3 箇所） / `return respond(…)`: 引数の `deviceCookiesOf(c.req.raw),` を足した（3 箇所） / `dependenciesOf()` の呼び出し を足した（3 箇所） / `deviceCookiesOf()` の呼び出し を足した（3 箇所） / `submitDeviceUserCode()` の呼び出し: 引数 `dependenciesOf(c)` を足した / `submitDeviceUserCode()` の呼び出し: 引数 `deviceCookiesOf(c.req.raw)` を足した -->
<!-- 届く先: hono:device -->
`/device` の 3 つの POST（`POST /device`、`POST /device/login`、`POST /device/approve`）が、ステップにリクエストコンテキスト `c` を渡す代わりに、`dependenciesOf(c)` の依存と、マッパー（`request.ts`）の `deviceCookiesOf()` が `c.req.raw` から取り出した `Cookie` ヘッダーを渡す。フォームは、今までどおりルーターのボディの解析で読む。応答は変わらない。

<!-- 関連するテスト（14）: should mount the endpoints of the enabled features / should serve the endpoints of the enabled features / should render the code entry form pre-filled with the user_code of the query / should answer an unknown code with 400 and the reason-free message / should answer a matching code with the sign-in form and the binding cookie / should answer 401 with the error page without an OP session / should answer 403 with the error page when the OP session holds no binding cookie / should answer 429 once the last allowed attempt failed / should walk a browser through code entry, sign-in and approval to the completed screen / should hand OPTIONS $path to the provider ほか 4。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 応答は変わらないので、`page.tsx` を通すテスト（`page.test.tsx`、API と E2E のテスト）は変えず、移す前と同じ応答を返すことの確かめに使う。`page.test.tsx` が渡す自前のデバイスのストアは、テストの道具（`mountPage()`）がリクエストの依存にも重ねるようにした。ステップに渡す値は、ステップを直接呼ぶテスト（`steps/*.test.ts`）と、マッパーのテスト（`request.test.ts`）で確かめる。

## deviceCookiesOf <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/request.ts#deviceCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:device -->
今まで 3 つのステップが `c.req.header('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。OP のセッションの Cookie と `user_code` のバインディング Cookie は、ステップがこのヘッダーから読む。ヘッダーが無いときに `null` を返すのも、今までの `?? null` と同じである。

## submitDeviceDecision <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision -->

<!-- 自動要約: 宣言を `submitDeviceDecision(c, input)` から `submitDeviceDecision(deps, browser, input)` に変えた / 処理 `const deviceStore = deps.deviceAuthorizationStore`: 式を書き換えた / `parseSessionId()` の呼び出し: 引数の 式を書き換えた / 条件 `sessionId`: `deps.` を足した / `browserSessionStore.get()` を `deps.browserSessionStore.get()` に置き換えた / `await validateVerificationBinding()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: hono:device -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`deviceAuthorizationStore`、`browserSessionStore`、`consentResolver`）と、ブラウザが送った `Cookie` ヘッダー（`deviceCookiesOf()`）、承認フォームの値を受け取る。Next.js の `/device/approve` の Route Handler からも同じステップを呼べるようにするためである。
同意とグラントを記録するときのサブジェクトには、承認したレコードのサブジェクトの代わりに、OP のセッションのサブジェクトを渡す。`approveDeviceAuthorization()` がレコードに書くのと同じ値で、依存に型が付いたので、型の上で必ずある方を使う。グラント ID は承認で必ず作られるが、型の上では無いこともあるので、あるときだけ記録する（Next.js の Route Handler と同じ書き方）。照合、レコードの更新、記録する同意とグラント、返す結果は変わらない。

## submitDeviceLogin <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.ts#submitDeviceLogin -->

<!-- 自動要約: 宣言を `submitDeviceLogin(c, input)` から `submitDeviceLogin(deps, browser, input)` に変えた / 処理 `const deviceStore = deps.deviceAuthorizationStore`: 式を書き換えた / `await validateVerificationBinding()` の呼び出し: 引数の 式を書き換えた / `parseDeviceBindingSecret()` の呼び出し: 引数の 式を書き換えた / `userStore.authenticate()` を `deps.userStore.authenticate()` に置き換えた / `browserSessionStore.set()` を `deps.browserSessionStore.set()` に置き換えた -->
<!-- 届く先: hono:device -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`deviceAuthorizationStore`、`browserSessionStore`、`userStore`）と、ブラウザが送った `Cookie` ヘッダー（`deviceCookiesOf()`）、ログインフォームの値を受け取る。Next.js の `/device/login` の Route Handler からも同じステップを呼べるようにするためである。確かめる順序（`user_code`、バインディング Cookie、`csrf_token`、認証情報）、失敗の回数の記録、作るセッション、返す結果は変わらない。

## submitDeviceUserCode <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode -->

<!-- 自動要約: 宣言を `submitDeviceUserCode(c, submittedUserCode)` から `submitDeviceUserCode(deps, browser, submittedUserCode)` に変えた / 処理 `const deviceStore = deps.deviceAuthorizationStore`: 式を書き換えた / `parseSessionId()` の呼び出し: 引数の 式を書き換えた / 条件 `sessionId`: `deps.` を足した / `browserSessionStore.get()` を `deps.browserSessionStore.get()` に置き換えた / 処理 `const browserSessionStore = c.get('browserSession…` を消した -->
<!-- 届く先: hono:device -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`deviceAuthorizationStore`、`browserSessionStore`）と、ブラウザが送った `Cookie` ヘッダー（`deviceCookiesOf()`）、フォームの `user_code` を受け取る。Next.js の `POST /device` の Route Handler からも同じステップを呼べるようにするためである。照合、作り直すバインディング、返す結果は変わらない。

## GET <!-- nextjs:app/(device-authorization-grant)/device/route.ts#GET -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / JSDoc を変えた -->
<!-- 届く先: nextjs:device -->
`GET /device` も、ほかのエンドポイントと同じく、まず `dependencies()` で依存を受け取り、署名鍵を読めなければ 503 の `server_error` で応答する。Hono / Express / Fastify は、ルーターに入る前の `setRequestContext()` で同じ応答をしているので、それに揃えた。入力フォームは鍵を使わないが、鍵を読めない OP は、どのエンドポイントも止める。鍵を読めるときの応答（入力フォーム）は変わらない。`dependencies()` を待つので、関数は `async` になった。

## POST <!-- nextjs:app/(device-authorization-grant)/device/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `readFormFields()` を `String()` に置き換えた / `String()` の呼び出し: 引数の 式を書き換えた / `String()` の呼び出し: 受け取る名前を `form` から `submittedUserCode` に変えた / `return respondToDevice(…)`: `loginScreen()` を `respondToDevice()` に置き換えた -->
<!-- 届く先: nextjs:device -->
`POST /device` の照合とバインディングを、Route Handler に書いていた処理の代わりに、Hono などと同じステップ `submitDeviceUserCode()` に任せる。Route Handler は `dependencies()` の依存、`deviceCookiesOf()` が取り出した `Cookie` ヘッダー、フォームの `user_code` を渡し、結果を `respondToDevice()` が画面にする。署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する（Hono などと同じ）。ほかの応答（入力フォーム、ログインフォーム、承認画面、`Set-Cookie`）とレコードの更新は、書き換え前のコードと並べて同じであることを確かめた。

## approvalScreen <!-- nextjs:app/(device-authorization-grant)/device/screens.ts#approvalScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:device -->
画面を返すのが `respondToDevice()` だけになったので、export をやめた。HTML は変わらない。

## completedScreen <!-- nextjs:app/(device-authorization-grant)/device/screens.ts#completedScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:device -->
画面を返すのが `respondToDevice()` だけになったので、export をやめた。HTML は変わらない。

## invalidUserCodeScreen <!-- nextjs:app/(device-authorization-grant)/device/screens.ts#invalidUserCodeScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:device -->
画面を返すのが `respondToDevice()` だけになったので、export をやめた。HTML とステータス（400）は変わらない。

## loginScreen <!-- nextjs:app/(device-authorization-grant)/device/screens.ts#loginScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:device -->
画面を返すのが `respondToDevice()` だけになったので、export をやめた。HTML は変わらない。

## respondToDevice <!-- nextjs:app/(device-authorization-grant)/device/screens.ts#respondToDevice -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device -->
ステップの結果（`DeviceOutcome`）を、Hono の `page.tsx` の `respond()` と同じ対応で、入力フォーム、ログインフォーム、承認画面、完了画面、OP のエラーページにし、結果の Cookie を付ける。3 つの Route Handler が同じ変換を使うので、Route Handler の隣の `screens.ts` に置いた（`route.ts` は HTTP のハンドラーとセグメントの設定しか export できない）。今まで `verificationFailureScreen()` が画面にしていた検証の失敗は、ステップの `verificationFailure()` が `error` の結果にし、ここでエラーページにする。

## remainingTtlSeconds <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#remainingTtlSeconds -->

<!-- 自動要約: app/(device-authorization-grant)/device/route.ts から移した / 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:device -->
`route.ts` に写していた関数の代わりに、Hono などと同じ `outcome.ts` の関数を置いた。計算は変わらない。

## deviceCookiesOf <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/request.ts#deviceCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device -->
Hono などと同じマッパーを置いた。今まで 3 つの Route Handler が `request.headers.get('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。

## submitDeviceUserCode <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:device -->
Hono などと同じステップを `_oidc-provider/` の同じパスに置いた。`POST /device` の Route Handler に書いていた照合、バインディングの作り直し、セッションの確かめと同じことをし、応答の代わりに結果を返す。ストアは、今まで使っていた `stores` と `deviceAuthorizationStore` と同じものを、依存から受け取る。

## POST <!-- nextjs:app/(device-authorization-grant)/device/approve/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return respondToDevice(…)` を足した / 処理 `const submittedUserCode = String(form.get('user_c…` を消した / 処理 `const csrfToken = String(form.get('csrf_token') ?…` を消した / `findPendingRecordByUserCode()` の呼び出し を消した -->
<!-- 届く先: なし -->
`POST /device/approve` の確認と決定の記録を、Route Handler に書いていた処理の代わりに、Hono などと同じステップ `submitDeviceDecision()` に任せる。Route Handler は依存、`Cookie` ヘッダー、承認フォームの値を渡し、結果を `respondToDevice()` が画面にする。署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。ほかの応答、レコードの更新、同意とグラントの記録は、書き換え前のコードと並べて同じであることを確かめた。

## POST <!-- nextjs:app/(device-authorization-grant)/device/login/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return respondToDevice(…)`: `approvalScreen()` を `respondToDevice()` に置き換えた / `return respondToDevice(…)`: 引数 `await submitDeviceLogin(deps, deviceCoo…` を足した / `return respondToDevice(…)`: 引数 `{ userCode: record.userCodeDisplay, csr…` を消した / `return respondToDevice(…)`: 引数 `[buildSessionCookie(sessionId)]` を消した -->
<!-- 届く先: なし -->
`POST /device/login` の確認とログインを、Route Handler に書いていた処理の代わりに、Hono などと同じステップ `submitDeviceLogin()` に任せる。Route Handler は依存、`Cookie` ヘッダー、ログインフォームの値を渡し、結果を `respondToDevice()` が画面にする。署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。ほかの応答、失敗の回数の記録、保存するセッションは、書き換え前のコードと並べて同じであることを確かめた。

## verificationFailure <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#verificationFailure -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じ関数を置いた。今まで `screens.ts` の `verificationFailureScreen()` がしていたことのうち、どの失敗をどのステータスにするかをここで決め、エラーページにするのは `respondToDevice()` に任せる。

## submitDeviceDecision <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じステップを置いた。`/device/approve` の Route Handler に書いていた確認、承認か拒否の記録、同意とグラントの記録と同じことをし、応答の代わりに結果を返す。同意とグラントは、今までと同じく OP のセッションのサブジェクトで記録する。

## submitDeviceLogin <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.ts#submitDeviceLogin -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じステップを置いた。`/device/login` の Route Handler に書いていた確認、失敗の回数の記録、セッションの保存と同じことをし、応答の代わりに結果を返す。

## ciba <!-- endpoint:ciba -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `return respond(…)`: 引数の 式を書き換えた / `dependenciesOf()` の呼び出し を足した（3 箇所） / `cibaCookiesOf()` の呼び出し を足した（3 箇所） / `prepareCibaDevice()` の呼び出し: 引数 `dependenciesOf(c)` を足した / `prepareCibaDevice()` の呼び出し: 引数 `cibaCookiesOf(c.req.raw)` を足した -->
<!-- 届く先: hono:ciba -->
`/ciba` の 3 つのルート（`GET /ciba`、`POST /ciba/login`、`POST /ciba/approve`）が、ステップにリクエストコンテキスト `c` を渡す代わりに、`dependenciesOf(c)` の依存と、マッパー（`request.ts`）の `cibaCookiesOf()` が `c.req.raw` から取り出した `Cookie` ヘッダーを渡す。フォームは、今までどおりルーターのボディの解析で読む。応答は変わらない。

<!-- 関連するテスト（13）: should render the sign-in form with the login binding cookie without an OP session / should render the signed-in user's pending requests with their binding_message / should answer 403 with the error page without the login binding cookie / should answer 401 with the error page without an OP session / should answer 400 with the error page for a decision other than approve or deny / should walk a browser through sign-in and approval to the completed screen / should hand OPTIONS $path to the provider / should keep several Set-Cookie headers of one response apart / should hand OPTIONS $path to the provider / should keep several Set-Cookie headers of one response apart ほか 3。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 応答は変わらないので、`page.tsx` を通すテスト（`page.test.tsx`、API と E2E のテスト）は変えず、移す前と同じ応答を返すことの確かめに使う。`page.test.tsx` が渡す自前の CIBA のストアは、テストの道具（`mountPage()`）がリクエストの依存にも重ねる。ステップに渡す値は、ステップを直接呼ぶテスト（`steps/*.test.ts`）と、マッパーのテスト（`request.test.ts`）で確かめる。

## listPendingRequests <!-- hono:oidc-provider/features/ciba/endpoints/ciba/outcome.ts#listPendingRequests -->

<!-- 自動要約: 宣言を `listPendingRequests(c, subject)` から `listPendingRequests(deps, subject)` に変えた / `listPendingCibaRequests()` の呼び出し: 引数の `cibaStore` を `deps.cibaAuthenticationRequestStore` に変えた / 処理 `const cibaStore = c.get('cibaAuthenticationReques…` を消した / JSDoc を変えた -->
<!-- 届く先: hono:ciba -->
保留中の一覧を作る関数が、リクエストコンテキスト `c` の代わりに、使う依存（`cibaAuthenticationRequestStore`）を受け取る。この関数を呼ぶ 2 つのステップ（`prepareCibaDevice()`、`submitCibaLogin()`）が、受け取った依存をそのまま渡せるようにするためである。取得するリクエスト、作り直す CSRF トークン、絞り込むスコープは変わらない。

## cibaCookiesOf <!-- hono:oidc-provider/features/ciba/endpoints/ciba/request.ts#cibaCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:ciba -->
今まで 3 つのステップが `c.req.header('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。OP のセッションの Cookie とログイントランザクションのバインディング Cookie は、ステップがこのヘッダーから読む。ヘッダーが無いときに `null` を返すのも、今までの `?? null` と同じである。

## prepareCibaDevice <!-- hono:oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice -->

<!-- 自動要約: 宣言を `prepareCibaDevice(c)` から `prepareCibaDevice(deps, browser)` に変えた / `parseSessionId()` の呼び出し: 引数の 式を書き換えた / 条件 `sessionId`: `deps.` を足した / `browserSessionStore.get()` を `deps.browserSessionStore.get()` に置き換えた / `return { kind, requests, cookies }`: `c` を `deps` に変えた / `listPendingRequests()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:ciba -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`browserSessionStore`、`cibaLoginTransactionStore`、`cibaAuthenticationRequestStore`）と、ブラウザが送った `Cookie` ヘッダー（`cibaCookiesOf()`）を受け取る。Next.js の `/ciba` の Route Handler からも同じステップを呼べるようにするためである。セッションの有無で分ける結果、作るログイントランザクション、バインディング Cookie は変わらない。

## submitCibaDecision <!-- hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision -->

<!-- 自動要約: 宣言を `submitCibaDecision(c, input)` から `submitCibaDecision(deps, browser, input)` に変えた / 処理 `const cibaStore = deps.cibaAuthenticationRequestS…`: 式を書き換えた / `parseSessionId()` の呼び出し: 引数の 式を書き換えた / 条件 `sessionId`: `deps.` を足した / `browserSessionStore.get()` を `deps.browserSessionStore.get()` に置き換えた / `generateRandomString()` の呼び出し を足した -->
<!-- 届く先: hono:ciba -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`browserSessionStore`、`cibaAuthenticationRequestStore`、`consentResolver`）と、ブラウザが送った `Cookie` ヘッダー（`cibaCookiesOf()`）、承認フォームの値を受け取る。Next.js の `/ciba/approve` の Route Handler からも同じステップを呼べるようにするためである。
同意とグラントを記録するときは、承認したレコードのサブジェクトとグラント ID の代わりに、OP のセッションのサブジェクトと、このステップが作って `approveCibaRequest()` に渡したグラント ID を使う。`approveCibaRequest()` はサブジェクトが一致しないリクエストを拒み、渡したグラント ID をそのままレコードに書くので、値は変わらない。依存に型が付き、レコードの側の値は型の上では無いこともあるため、必ずある方を使う（Next.js の Route Handler と同じ書き方）。照合、リクエストの更新、記録する同意とグラント、返す結果は変わらない。

## submitCibaLogin <!-- hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.ts#submitCibaLogin -->

<!-- 自動要約: 宣言を `submitCibaLogin(c, input)` から `submitCibaLogin(deps, browser, input)` に変えた / 処理 `const loginTransactionStore = deps.cibaLoginTrans…`: 式を書き換えた / `validateCibaLoginSubmission()` の呼び出し: 引数の `c.req` を `browser` に変えた / `validateCibaLoginSubmission()` の呼び出し: 引数の `header('Cookie') ?? null` を `cookie` に変えた / `parseCibaLoginBindingSecret()` の呼び出し: 引数の 式を書き換えた / `userStore.authenticate()` を `deps.userStore.authenticate()` に置き換えた -->
<!-- 届く先: hono:ciba -->
ステップが、リクエストコンテキスト `c` の代わりに、使う依存（`browserSessionStore`、`cibaLoginTransactionStore`、`userStore`、`cibaAuthenticationRequestStore`）と、ブラウザが送った `Cookie` ヘッダー（`cibaCookiesOf()`）、ログインフォームの値を受け取る。Next.js の `/ciba/login` の Route Handler からも同じステップを呼べるようにするためである。確かめる順序（バインディング Cookie、`csrf_token`、認証情報）、失敗の回数の記録、作るセッション、返す結果は変わらない。

## GET <!-- nextjs:app/(ciba)/ciba/route.ts#GET -->

<!-- 自動要約: `parseSessionId()` の呼び出し を `dependencies()` の呼び出し に置き換えた / 条件 `deps === undefined`: `session` を `deps === undefined` に変えた / `return signingKeysUnavailable()`: `pendingRequestsScreen()` を `signingKeysUnavailable()` に置き換えた / `return signingKeysUnavailable()`: 引数 `session.subject` を消した / `pendingRequestsScreen()` の呼び出し を `signingKeysUnavailable()` の呼び出し に置き換えた / `return respondToCiba(…)`: `loginScreen()` を `respondToCiba()` に置き換えた -->
<!-- 届く先: nextjs:ciba -->
`GET /ciba` の判断（OP のセッションがあれば一覧、なければログイントランザクションを作ってログインフォーム）を、Route Handler に書いていた処理の代わりに、Hono などと同じステップ `prepareCibaDevice()` に任せる。Route Handler は `dependencies()` の依存と、`cibaCookiesOf()` が取り出した `Cookie` ヘッダーを渡し、結果を `respondToCiba()` が画面にする。
署名鍵を読めないときは、トランザクションを作らずに 503 の `server_error` で応答する。Hono / Express / Fastify は、ルーターに入る前の `setRequestContext()` で同じ応答をしているので、それに揃えた。ログインフォームと一覧は鍵を使わないが、鍵を読めない OP は、どのエンドポイントも止める。ほかの応答（ログインフォーム、一覧、バインディング Cookie）と、作り直す `csrf_token` は、書き換え前のコードと並べて同じであることを確かめた。

## completedScreen <!-- nextjs:app/(ciba)/ciba/screens.ts#completedScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:ciba -->
画面を返すのが `respondToCiba()` だけになったので、export をやめた。HTML は変わらない。

## loginScreen <!-- nextjs:app/(ciba)/ciba/screens.ts#loginScreen -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: nextjs:ciba -->
画面を返すのが `respondToCiba()` だけになったので、export をやめた。HTML は変わらない。

## pendingRequestsScreen <!-- nextjs:app/(ciba)/ciba/screens.ts#pendingRequestsScreen -->

<!-- 自動要約: 宣言を `pendingRequestsScreen(subject, cookies)` から `pendingRequestsScreen(requests, cookies)` に変えた / 繰り返し `const requestListHtml = requests .map((…) => …).j…`: `scope` を `scopes` に変えた / 繰り返し `const requestListHtml = requests .map((…) => …).j…`: `` <section> <p>Client <strong>${escapeH…` を `` <section> <p>Client <strong>${escapeH…` に変えた / 繰り返し `const scopeListHtml = request.scopes .map((…) => …`: `scope` を `scopes` に変えた / `return `…``: `` <section> <p>Client <strong>${escapeH…` を `` <section> <p>Client <strong>${escapeH…` に変えた / `escapeHtml()` の呼び出し: 引数の `?? ''` を消した -->
<!-- 届く先: nextjs:ciba -->
一覧の画面が、ストアを読む代わりに、ステップが `listPendingRequests()` で作った一覧（`CibaPendingRequest`）を受け取って描くだけになった。保留中のリクエストを取り出し、`csrf_token` を作り直して保存し、スコープを `resolveGrantableScopes()` で絞るのは、今まで画面がしていたことと同じで、それをステップの側でする。設計の文書（`apps/map/docs/design-framework-independence.md`）が、`screens.ts` にはストアを読む処理を置かないと決めたためである。
描くのは、絞ったスコープ（`scopes`）、ステップが数えた残りの秒数（`expiresInSeconds`）、作り直した `csrf_token` で、HTML は変わらない。ストアを読まなくなったので、関数は `async` でなくなり、export もやめた。

## respondToCiba <!-- nextjs:app/(ciba)/ciba/screens.ts#respondToCiba -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:ciba -->
ステップの結果（`CibaOutcome`）を、Hono の `page.tsx` の `respond()` と同じ対応で、ログインフォーム、保留中の一覧、完了画面、OP のエラーページにし、結果の Cookie を付ける。3 つの Route Handler が同じ変換を使うので、Route Handler の隣の `screens.ts` に置いた（`route.ts` は HTTP のハンドラーとセグメントの設定しか export できない）。今まで `verificationFailureScreen()` が画面にしていた検証の失敗は、ステップの `verificationFailure()` が `error` の結果にし、ここでエラーページにする。エラーページの文言とステータスは、今までの Route Handler と同じである。

## listPendingRequests <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#listPendingRequests -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:ciba -->
Hono などと同じ関数を `_oidc-provider/` の同じパスに置いた。今まで `screens.ts` の `pendingRequestsScreen()` がしていた、保留中のリクエストの取り出し、`csrf_token` の作り直し、スコープの絞り込みを、画面の代わりにここでする。ストアは、今まで使っていた `cibaAuthenticationRequestStore` と同じものを、依存から受け取る。

## cibaCookiesOf <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/request.ts#cibaCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:ciba -->
Hono などと同じマッパーを置いた。今まで 3 つの Route Handler が `request.headers.get('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。

## prepareCibaDevice <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:ciba -->
Hono などと同じステップを `_oidc-provider/` の同じパスに置いた。`GET /ciba` の Route Handler に書いていたセッションの確かめ、一覧の作成、ログイントランザクションとバインディング Cookie の発行と同じことをし、応答の代わりに結果を返す。ストアは、今まで使っていた `stores` と CIBA のストアと同じものを、依存から受け取る。

## POST <!-- nextjs:app/(ciba)/ciba/approve/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return respondToCiba(…)` を足した / 処理 `const authReqId = String(form.get('auth_req_id') …` を消した / 処理 `const csrfToken = String(form.get('csrf_token') ?…` を消した / 処理 `const decision = String(form.get('decision') ?? '…` を消した -->
<!-- 届く先: なし -->
`POST /ciba/approve` の確認と決定の記録を、Route Handler に書いていた処理の代わりに、Hono などと同じステップ `submitCibaDecision()` に任せる。Route Handler は依存、`Cookie` ヘッダー、承認フォームの値を渡し、結果を `respondToCiba()` が画面にする。署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。ほかの応答、リクエストの更新、同意とグラントの記録は、書き換え前のコードと並べて同じであることを確かめた。

## POST <!-- nextjs:app/(ciba)/ciba/login/route.ts#POST -->

<!-- 自動要約: `dependencies()` の呼び出し を足した / 条件 `deps === undefined` を足した（早期リターン） / `return respondToCiba(…)`: `pendingRequestsScreen()` を `respondToCiba()` に置き換えた / `return respondToCiba(…)`: 引数 `await submitCibaLogin(deps, cibaCookies…` を足した / `return respondToCiba(…)`: 引数 `user.sub` を消した / `return respondToCiba(…)`: 引数 `[ buildSessionCookie(sessionId), buildC…` を消した -->
<!-- 届く先: なし -->
`POST /ciba/login` の確認とログインを、Route Handler に書いていた処理の代わりに、Hono などと同じステップ `submitCibaLogin()` に任せる。Route Handler は依存、`Cookie` ヘッダー、ログインフォームの値を渡し、結果を `respondToCiba()` が画面にする。署名鍵を読めないときは、フォームを読まずに 503 の `server_error` で応答する。ほかの応答、失敗の回数の記録、保存するセッションは、書き換え前のコードと並べて同じであることを確かめた。

## verificationFailure <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#verificationFailure -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じ関数を置いた。今まで `screens.ts` の `verificationFailureScreen()` がしていたことのうち、どの失敗をどのステータスにするかをここで決め、エラーページにするのは `respondToCiba()` に任せる。

## submitCibaDecision <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じステップを置いた。`/ciba/approve` の Route Handler に書いていた確認、承認か拒否の記録、スコープの絞り込み、同意とグラントの記録と同じことをし、応答の代わりに結果を返す。同意とグラントは、今までと同じく OP のセッションのサブジェクトと、このステップが作ったグラント ID で記録する。
グラントの記録は、今までの `resolvers.consentResolver.recordGrant(…)` の代わりに、依存の `consentResolver` の `recordGrant?.(…)` を呼ぶ。依存の `consentResolver` は `provider.ts` の `resolvers.consentResolver` と同じもので、`recordGrant` を持つので、記録は変わらない。`recordGrant` を持たないリゾルバに差し替えたときは、今までは例外になったが、これからは記録を飛ばす（Hono などと同じ）。

## submitCibaLogin <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.ts#submitCibaLogin -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono などと同じステップを置いた。`/ciba/login` の Route Handler に書いていた確認、失敗の回数の記録、セッションの保存、一覧の作成と同じことをし、応答の代わりに結果を返す。失敗の回数の上限は、今までどおり `cibaConfig.maxLoginAttempts` から読む。

## googleCallbackCookiesOf <!-- hono:oidc-provider/features/google-login/endpoints/login-google/request.ts#googleCallbackCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:login-google -->
`[verify-google-callback]` のブロックで、今までステップが `c.req.header('Cookie')` で読んでいた `Cookie` ヘッダーを取り出す。ヘッダーが運ぶ `g_csrf_token` の Cookie を、ステップがボディの `g_csrf_token` と照合する（ダブルサブミット Cookie）。ないときは、今までと同じく `null` にする。ボディは読まない。

## textOf <!-- hono:oidc-provider/features/google-login/endpoints/login-google/page.ts#textOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`page.ts` がルーターのボディの解析で読んだフォームの値を、検証のステップに渡す形にする。文字列でない値（ファイルのパート）は `undefined` にして、今までの `readGoogleLoginParam()` と同じく、ないものとして扱う。ログインのフォームのように `String(value ?? '')` にすると、ファイルの `credential` が `[object File]` という文字列になり、今までの `missing_credential`（400）が ID トークンの検証の失敗（`invalid_id_token`、401）に変わってしまう。

## googleCallbackSubmissionOf <!-- nextjs:app/(google-login)/login/google/request.ts#googleCallbackSubmissionOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login-google -->
Next.js のルートの縁のマッパー。`readFormFields()` で読んだフォームから、検証のステップが読む `credential` と `g_csrf_token` を取り出す。Hono では `page.ts` がルーターのボディの解析で同じ値を読む。
今までのルートはフォームをそのまま `handleGoogleLoginRedirect()` に渡していた。そこでの扱いと同じく、欄の最初の値を使い、文字列でない値（ファイルのパート）は無いものとする。

## textOf <!-- nextjs:app/(google-login)/login/google/request.ts#textOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login-google -->
`googleCallbackSubmissionOf()` が使う。欄の値が文字列でなければ `undefined` にする。`String()` で文字列に直すと、ファイルの `credential` が欠落（`missing_credential`）ではなく不正な ID トークン（`invalid_id_token`）として扱われ、エラーページに出るコードが今までと変わるので、型で分ける。

## completeGoogleLogin <!-- nextjs:app/(google-login)/login/google/route.ts#completeGoogleLogin -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login-google -->
Google でのログインのコールバックのブロックを、Hono のパイプライン（`completeGoogleLogin()`）と同じ並びとマーカーで、共有のステップを呼ぶ形にした。後ろの 4 つはログインのステップそのものである。依存、`config.googleLogin`、リクエストを受け取り、ステップの結果を今までと同じリダイレクト（失敗は OP のエラーページへの 303、成功は同意画面への 302）にする。
セッションは、`login/session.ts` の `startSession()` と `cookies()` の代わりに `[discard-session-for-fresh-login]`、`[establish-session]`、`[hand-off-to-consent]` のステップが確立し、OP のセッションの Cookie を `Set-Cookie` で付ける（属性は今までと同じで、属性の順序と `SameSite` の値の大文字と小文字だけが変わる）。`startSession()` を使っていたのはこのルートだけだったので、`login/session.ts` は消した。`prompt=login` などで破棄するセッションの ID は、ログインフォームの送信先と同じく、`cookies()` の代わりに `Cookie` ヘッダーの最初の `session_id` の値をそのまま読む。`session_id` を重ねて送ったときと、パーセントエンコードした値のときだけ、破棄するセッションが今までと違いうる。
書き換え前のルートと新しいルートに同じリクエストを送り、27 の場面（未設定、URL エンコードと multipart の成功、重複した欄、ファイルの欄、JSON、壊れた multipart、欄と Cookie の欠落、CSRF の不一致、検証器の拒否と例外、ID トークンの nonce の欠落と未知の nonce、`hd` と `email_verified`、アカウントの解決の失敗、トランザクションの消失と期限切れ、`prompt` とセッションの組み合わせ、同じアカウントの再ログイン）で、ステータス、`Location`、Cookie の属性、保存するセッションと認証セッション、ユーザーの登録、nonce の消費、検証器の呼び出しが同じになることを確かめた。

## googleCallbackCookiesOf <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/request.ts#googleCallbackCookiesOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login-google -->
Hono と同じ内容の共有のマッパー。`[verify-google-callback]` のブロックで、`g_csrf_token` の Cookie を含む `Cookie` ヘッダーを読む。今までのルートも、`Cookie` ヘッダーをそのまま `handleGoogleLoginRedirect()` に渡していた。

## sessionCookieOf <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/request.ts#sessionCookieOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login-google -->
Hono と同じ内容の共有のマッパー。`[discard-session-for-fresh-login]` のブロックで、OP のセッションの Cookie を `Cookie` ヘッダーから読む。今までは `login/session.ts` の `startSession()` が `cookies()` で同じ Cookie を読んでいた。

## verifyGoogleLoginCallback <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts#verifyGoogleLoginCallback -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:login-google -->
Hono と同じ内容の共有のステップ。今までルートが続けて呼んでいた `handleGoogleLoginRedirect()` と `resolveGoogleLoginSubject()` を、依存（nonce のストア、ID トークンの検証器、Google アカウントの解決）、設定、`Cookie` ヘッダー、フォームの値で呼ぶ。`GoogleLoginError` は、ルートが OP のエラーページへ 303 でリダイレクトするエラーにする。ページに出すコードと説明は今までと同じ（`code` と `message`）である。

## resolvePromptNoneSession <!-- core:auth-transaction.ts#resolvePromptNoneSession -->

<!-- 自動要約: 宣言を `resolvePromptNoneSession(transaction, sessionResolver, request)` から `resolvePromptNoneSession(transaction, sessionResolver, input)` に変えた / `return requirePromptNoneSession(…)`: 引数の `request` を `input` に変えた / `sessionResolver.resolve()` の呼び出し: 引数の `request` を `input` に変えた / `requirePromptNoneSession()` の呼び出し: 引数の `request` を `input` に変えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize, nextjs:authorize -->
`SessionResolver` に、セッションを探すために渡す値の型の型引数 `TInput`（既定は `Request`）を足したので、同じ型引数を受け取り、受け取った値をそのまま `sessionResolver.resolve()` に渡す形にした。認可エンドポイントのステップが、受信した `Request` の代わりにリクエストから取り出した値（`Cookie` ヘッダーの値）を渡せるようにするためで、設計の文書（`apps/map/docs/design-framework-independence.md` の「セッションを探す値」）で決めた。
既定の型引数が今までの型なので、今までどおり `Request` を渡す呼び出し（生成コードの認可エンドポイントを含む）は、型も振る舞いも変わらない。第 3 引数の名前が `request` から `input` に変わっただけである。

## processAuthorizationRequest <!-- hono:oidc-provider/endpoints/authorize/pipeline.ts#processAuthorizationRequest -->

<!-- 自動要約: 宣言を `processAuthorizationRequest(c)` から `processAuthorizationRequest(deps, request, edge)` に変えた / 処理 `const issuer = deps.config.issuer`: `c` を `deps` に変えた / 処理 `const issuer = deps.config.issuer`: `get('config')` を `config` に変えた / `parseAuthorizationRequest()` の呼び出し: 引数の 式を書き換えた / `authorizationHttpRequestOf()` の呼び出し を足した / `resolvePushedAuthorizationRequest()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:authorize -->
ステップに、リクエストコンテキスト `c` の代わりに依存（`deps`）と、リクエストから取り出した値を渡す。`page.ts` が、依存、Web 標準の `Request`、縁だけが使う利用者の関数（`ProviderEdge`）を渡す。認可リクエストの HTTP の値は `request.ts` の `authorizationHttpRequestOf()` が、OP のセッションを探す値は `sessionRequestInputOf()` が取り出す。
セッションを探す値は、`prompt=none` と SSO のブロックの中でそれぞれ取り出す。どちらも外せるブロックなので、フロー文書で両方を外すと `edge` は読まれない引数になり、生成で `_edge` になる。ステップの順序、ブロックの目印、`catch` がリクエストの求めたレスポンスモードでエラーを返すことは変えない。
`prompt=none` と SSO のブロックは、認可コードを発行するステップの Promise を `await` してから返す。今までは待たずに `try` の中から返していたので、発行の失敗が `catch` に届かず、パイプラインの外へ投げられていた（`main` からあった誤り）。そのため、クライアントが登録した `alg` の ID トークンの署名鍵が無いインプリシットフローとハイブリッドフローのリクエストは、`server_error` をフラグメントに入れたリダイレクトではなく、フレームワークの 500 になっていた。これからは、ほかのステップの失敗と同じく `authorizationErrorOutcome()` が結果に変える。

## authorizationHttpRequestOf <!-- hono:oidc-provider/endpoints/authorize/request.ts#authorizationHttpRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize -->
認可リクエストの解析（`[parse-request]`）が読む値（HTTP メソッド、URL、`Content-Type` ヘッダー、`POST` のボディ）を `Request` から取り出すマッパー。ステップに `Request` を渡さないために足した。
ボディは `POST` のときだけ、`Content-Type` を確かめる前に一度だけ読む（設計の文書の「本文を読む位置」）。Hono の `c.req.text()` のキャッシュを通らないので、OP の前段でミドルウェアがボディを読み終えていると読めない。そのときは null を入れ、`parseAuthorizationRequest()` が投げる例外で `server_error`（500）になる。

## sessionRequestInputOf <!-- hono:oidc-provider/endpoints/authorize/request.ts#sessionRequestInputOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize -->
`prompt=none` と SSO のステップが `sessionResolver` に渡す値（`SessionRequestInput`）を作るマッパー。セッションのリゾルバに `Request` を渡さないために足した（設計の文書の「セッションを探す値」）。
`Cookie` ヘッダーのほかは、利用者が `customSessionRequestInputOf` で取り出した値を使う。`cookie` は利用者の値の後に入れるので、利用者の関数が `cookie` を返しても、既定のリゾルバが読む値は変わらない。ボディは読まない。

## completePromptNoneRequest <!-- hono:oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest -->

<!-- 自動要約: 宣言を `completePromptNoneRequest(c, input)` から `completePromptNoneRequest(deps, input, sessionRequest)` に変えた / 処理 `const errorResponse = (…) => …`: 式を書き換えた / `resolvePromptNoneSession()` の呼び出し: 引数 `deps.sessionResolver` を足した / `resolvePromptNoneSession()` の呼び出し: 引数 `sessionRequest` を足した / `resolvePromptNoneSession()` の呼び出し: 引数 `sessionResolver` を消した / `resolvePromptNoneSession()` の呼び出し: 引数 `c.req.raw` を消した -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`transactionStore`、`sessionResolver`、`consentResolver`）と、マッパーが取り出したセッションを探す値（`SessionRequestInput`）を受け取る。core の `resolvePromptNoneSession()` には、`Request` の代わりにその値を渡す。
依存の型がどちらのリゾルバも必ず持ち、`createApp()` が既定のリゾルバで埋めるので、リゾルバが無いときの分岐（`login_required` と `consent_required`）には届かなくなり、消した。その分岐だけを確かめていたテストも消した。ほかの判定と返す結果は変えない。

## createAuthorizationTransaction <!-- hono:oidc-provider/endpoints/authorize/steps/create-transaction.ts#createAuthorizationTransaction -->

<!-- 自動要約: 宣言を `createAuthorizationTransaction(c, validatedRequest, responseMode, codeConfirmat…` から `createAuthorizationTransaction(deps, validatedRequest, responseMode, codeConfir…` に変えた / 処理 `const stored = responseMode ? { ...transaction, r…` を足した / `transactionStore.put()` を `deps.transactionStore.put()` に置き換えた / `await deps.transactionStore.put()` の呼び出し: 引数の 式を書き換えた / 処理 `const transactionStore = c.get('transactionStore')` を消した -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`transactionStore`）だけを受け取る。ストアに型が付いたので、`responseMode` を足したトランザクションを、それを持てる型（`ResponseModeTransaction`）の値にしてから保存する。保存する値と返す値は変わらない。

## issueAuthorizationCodeResponse <!-- hono:oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

<!-- 自動要約: 宣言を `issueAuthorizationCodeResponse(c, input)` から `issueAuthorizationCodeResponse(deps, input)` に変えた / `return responseType.respond(deps, input)`: 引数の `c` を `deps` に変えた / `responseType.respond()` の呼び出し: 引数の `c` を `deps` に変えた / `completeAuthTransaction()` の呼び出し: 引数の `deps.` を足した / `createAuthorizationCode()` の呼び出し: 引数の `deps.` を足した / `authCodeStore.set()` を `deps.authCodeStore.set()` に置き換えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに依存を受け取り、機能が応答するレスポンスタイプの `respond()` にも依存を渡す。トランザクションを消してから認可コードを保存し、グラントを記録する順序と、返す認可レスポンスは変えない。

## parseAuthorizationRequest <!-- hono:oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequest -->

<!-- 自動要約: 宣言を `parseAuthorizationRequest(c)` から `parseAuthorizationRequest(input)` に変えた / `parseAuthorizationRequestParams()` の呼び出し: 引数の `c` を `input` に変えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、マッパーが取り出した値（`AuthorizationHttpRequestInput`）を受け取る、同期の関数にした。返す結果（3 つの `bad_request` とパラメータ）は変えない。
ボディはマッパーが先に読むので、`Content-Type` で拒否するリクエストも、ボディを読んでから拒否する。応答は変わらない。読めなかったボディ（null）は例外にし、今までボディを読めなかったときと同じく `server_error` で終わらせる。

## parseAuthorizationRequestParams <!-- hono:oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequestParams -->

<!-- 自動要約: 宣言を `parseAuthorizationRequestParams(c)` から `parseAuthorizationRequestParams(input)` に変えた / 条件 `input.method === 'POST'`: `c.req` を `input` に変えた / 処理 `const contentType = input.contentType ?? ''`: 式を書き換えた / 条件 `input.body === null` を足した（失敗で抜ける） / `return collectUniqueParams(new URLSearchParams(in…`: 引数の `raw` を `input.body` に変えた / `collectUniqueParams()` の呼び出し: 引数の `raw` を `input.body` に変えた -->
<!-- 届く先: hono:authorize -->
`parseAuthorizationRequest` と同じく、取り出した値からパラメータを読む。`POST` の `Content-Type` が違えば、ボディが読めなくても今までどおり null を返し（`bad_request` になる）、`Content-Type` が合うのにボディが null なら例外を投げる。`GET` と `HEAD` は今までどおり URL のクエリから読む。
`Content-Type` は、メディアタイプが `application/x-www-form-urlencoded` と一致するか（`isFormUrlEncoded()`）で確かめる。今までは、その名前で始まるかだけを確かめていた。

## resolveAuthorizationClient <!-- hono:oidc-provider/endpoints/authorize/steps/resolve-client.ts#resolveAuthorizationClient -->

<!-- 自動要約: 宣言を `resolveAuthorizationClient(c, params)` から `resolveAuthorizationClient(deps, params)` に変えた / `resolveClientForAuthorization()` の呼び出し: 引数の `deps.` を足した / 処理 `const clientResolver = c.get('clientResolver')` を消した -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`clientResolver`）だけを受け取る。`c.get('clientResolver')` で読んでいたのと同じ値で、クライアントを特定する手順と投げるエラーは変えない。

## authorizationErrorOutcome <!-- hono:oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome -->

<!-- 自動要約: 宣言を `authorizationErrorOutcome(c, error, responseMode)` から `authorizationErrorOutcome(deps, error, responseMode)` に変えた / `return { kind, response }`: `c` を `deps` に変えた / `return { kind, response }`: `get('config')` を `config` に変えた / `buildErrorResponse()` の呼び出し: 引数の 式を書き換えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`config`）だけを受け取る。エラーの認可レスポンスに付ける `iss` は、今までと同じ設定の issuer である。例外を結果に変える規則は変えない。

## reuseExistingSession <!-- hono:oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

<!-- 自動要約: 宣言を `reuseExistingSession(c, input)` から `reuseExistingSession(deps, input, sessionRequest)` に変えた / `sessionResolver.resolve()` を `deps.sessionResolver.resolve()` に置き換えた / `deps.sessionResolver.resolve()` の呼び出し: 引数の 式を書き換えた / 条件 `!promptValues.includes('consent')`: `consentResolver !== undefined &&` を消した / 条件 `!promptValues.includes('consent')`: `deps.` を足した / `consentResolver.hasConsent()` を `deps.consentResolver.hasConsent()` に置き換えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`sessionResolver`、`consentResolver`、`authSessionStore`）と、セッションを探す値（`SessionRequestInput`）を受け取る。
`completePromptNoneRequest` と同じ理由で、セッションのリゾルバが無いときの分岐と、同意のリゾルバが無いときに同意画面へ進める条件を消した。どちらのリゾルバも必ずあるので、判定と返す結果は変わらない。

## rejectCombinedPromptNone <!-- hono:oidc-provider/endpoints/authorize/steps/validate-prompt-combination.ts#rejectCombinedPromptNone -->

<!-- 自動要約: 宣言を `rejectCombinedPromptNone(c, promptValues, transactionId, transaction, issuer, r…` から `rejectCombinedPromptNone(deps, promptValues, transactionId, transaction, issuer…` に変えた / `transactionStore.delete()` を `deps.transactionStore.delete()` に置き換えた / 処理 `const transactionStore = c.get('transactionStore')` を消した -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`transactionStore`）だけを受け取る。拒否するときにトランザクションを消すことと、返すエラーは変えない。

## validateAuthorizationRequestParams <!-- hono:oidc-provider/endpoints/authorize/steps/validate-request.ts#validateAuthorizationRequestParams -->

<!-- 自動要約: 宣言を `validateAuthorizationRequestParams(c, input)` から `validateAuthorizationRequestParams(deps, input)` に変えた / 処理 `const { config } = deps`: 式を書き換えた / `validateResponseType()` の呼び出し: 引数の `supportedResponseTypes` を `supportedResponseTypesOf` に変えた / `validateResponseType()` の呼び出し: 引数の `features` を足した / `supportedResponseTypes()` の呼び出し を `supportedResponseTypesOf()` の呼び出し に置き換えた -->
<!-- 届く先: hono:authorize -->
OP が応答するレスポンスタイプの一覧を、`endpoints/authorize/response-type.ts` の `supportedResponseTypes()` の代わりに、機能の登録簿の `supportedResponseTypesOf(features)` から得る。ディスカバリーの `build-metadata` のステップを Next.js と同じ内容で共有するために、一覧を求める関数を、両方のツリーにある `features/feature.ts` へ移した。一覧（`code` と、機能が応答するレスポンスタイプ）は変わらない。
ステップは `c` の代わりに、使う依存（`config`）だけを受け取る。検証する内容と順序は変えない。

## verifyIdTokenHint <!-- hono:oidc-provider/endpoints/authorize/steps/verify-id-token-hint.ts#verifyIdTokenHint -->

<!-- 自動要約: 宣言を `verifyIdTokenHint(c, transactionId, transaction, issuer, responseMode)` から `verifyIdTokenHint(deps, transactionId, transaction, issuer, responseMode)` に変えた / `idTokenHintJwks()` の呼び出し: 引数の `c` を `deps` に変えた / 条件 `jwks === undefined` を消した / `transactionStore.delete()` を `deps.transactionStore.delete()` に置き換えた / 処理 `const transactionStore = c.get('transactionStore')` を消した / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`transactionStore`、`jwksProvider`、`idTokenSigningKeys`）だけを受け取り、`idTokenHintJwks()` に依存を渡す。
依存の組み立てが ID トークンの署名鍵を必ず入れ、`idTokenHintJwks()` が鍵の集合を必ず返すようになったので、鍵が無いときの分岐（`jwksProvider is not configured`）は起きなくなり、消した。その分岐だけを確かめていたテストも消し、鍵の集合を読めないときのテストは `jwksProvider` をオプションで渡す形に変えた。

## resolveJarmResponseContext <!-- hono:oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts#resolveJarmResponseContext -->

<!-- 自動要約: 宣言を `resolveJarmResponseContext(c, params, client, redirectUri, state, issuer)` から `resolveJarmResponseContext(deps, params, client, redirectUri, state, issuer)` に変えた / `return jarmResponseMode({ issuer, clientId, signi…`: 引数の `c` を `deps` に変えた / `selectJarmSigningKey()` の呼び出し: 引数の `c` を `deps` に変えた / `jarmResponseMode()` の呼び出し: 引数の `c` を `deps` に変えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`signingKeys`）だけを受け取り、依存を受け取るようになった `selectJarmSigningKey()` にそのまま渡す。返すレスポンスモードと、署名に使う鍵は変わらない。

## resolvePushedAuthorizationRequest <!-- hono:oidc-provider/features/par/steps/resolve-pushed-request.ts#resolvePushedAuthorizationRequest -->

<!-- 自動要約: 宣言を `resolvePushedAuthorizationRequest(c, params)` から `resolvePushedAuthorizationRequest(deps, params)` に変えた / `resolvePushedRequestUri()` の呼び出し: 引数の `deps.` を足した / 処理 `const parStore = c.get('parStore')` を消した -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`parStore`）だけを受け取る。プッシュしたリクエストを一度だけ展開することと、拒否するときのエラーは変えない。

## fetchRequestUri <!-- hono:oidc-provider/features/request-object/steps/fetch-request-uri.ts#fetchRequestUri -->

<!-- 自動要約: 宣言を `fetchRequestUri(c, params, client)` から `fetchRequestUri(deps, params, client)` に変えた / 処理 `const { config, outboundFetch } = deps`: 式を書き換えた / 処理 `const outboundFetch = c.get('outboundFetch')` を消した -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、使う依存（`config`、`outboundFetch`）だけを受け取る。テストは、`outboundFetch` を組み立ての後に `c.set()` で差し替えず、依存に入れて渡す形に変えた。取得の条件と拒否は変えない。

## resolveRequestObject <!-- hono:oidc-provider/features/request-object/steps/resolve-request-object.ts#resolveRequestObject -->

<!-- 自動要約: 宣言を `resolveRequestObject(c, params, client)` から `resolveRequestObject(deps, params, client)` に変えた / 処理 `const { config } = deps`: 式を書き換えた / `getClientKeyResolver()` の呼び出し: 引数の `c` を `deps` に変えた -->
<!-- 届く先: hono:authorize -->
`c` の代わりに、クライアントの鍵を読む依存（`ClientKeyResolverDependencies`）を受け取り、`getClientKeyResolver()` にそのまま渡す。
テストは、`outboundFetch` を組み立ての後に `c.set()` で差し替えず、オプションで渡す形に変えた。ステップが読む依存は、組み立てのときに決まるためである。検証の内容と順序は変えない。

## createStoreResolvers <!-- hono:oidc-provider/resolvers.ts#createStoreResolvers -->

<!-- 自動要約: `SessionResolver.resolve` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
`sessionResolver` が、`Request` の代わりにリクエストから取り出した値（`SessionRequestInput`）を受け取り、その `cookie` から `session_id` を読む。セッションを探す共有のステップに `Request` を渡さないためである（設計の文書の「セッションを探す値」）。読む Cookie と返すセッションは変わらない。

## createStoreResolvers <!-- nextjs:app/_oidc-provider/resolvers.ts#createStoreResolvers -->

<!-- 自動要約: `SessionResolver.resolve` の実装: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のファイルなので、`sessionResolver` は同じく、リクエストから取り出した値（`SessionRequestInput`）の `cookie` から `session_id` を読む。読む Cookie と返すセッションは変わらない。

## createApp <!-- hono:oidc-provider/app.ts#createApp -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた -->
<!-- 届く先: なし -->
オプションの型を `CreateAppOptions` にした。`SessionRequestInput` に項目を足したのに `customSessionRequestInputOf` を渡さない呼び出しを、型検査で落とすためである。`OidcProviderOptions` は機能が広げるインターフェースのまま残す。組み立てる OP は変わらない。

## noCustomSessionRequestInput <!-- hono:oidc-provider/app.ts#noCustomSessionRequestInput -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`SessionRequestInput` に項目を足していないときの、値を取り出す関数の既定。項目を足すと `customSessionRequestInputOf` はオプションの型で必須になるので、項目があるのにこの関数が使われることはない。

## providerEdgeOf <!-- hono:oidc-provider/app.ts#providerEdgeOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`createApp()` / `applyOidc()` のオプションから縁の値（`ProviderEdge`）を作る。`customSessionRequestInputOf` が無ければ、空のオブジェクトを返す関数を入れる。`SessionRequestInput` に項目を足していなければ、それがそのまま足した値になる。

## handleAuthorizationRequest <!-- hono:oidc-provider/endpoints/authorize/page.ts#handleAuthorizationRequest -->

<!-- 自動要約: `return respond(…)`: 引数の 式を書き換えた / `dependenciesOf()` の呼び出し を足した / `edgeOf()` の呼び出し を足した / `processAuthorizationRequest()` の呼び出し: 引数 `dependenciesOf(c)` を足した / `processAuthorizationRequest()` の呼び出し: 引数 `c.req.raw` を足した / `processAuthorizationRequest()` の呼び出し: 引数 `edgeOf(c)` を足した -->
<!-- 届く先: なし -->
パイプラインに、`c` の代わりに依存（`dependenciesOf(c)`）、Web 標準の `Request`（`c.req.raw`）、縁の値（`edgeOf(c)`）を渡す。結果を HTTP のレスポンスにする `respond()` は変えない。

## screenUrl <!-- hono:oidc-provider/endpoints/authorize/page.ts#screenUrl -->

<!-- 自動要約: `dependenciesOf()` の呼び出し を足した / 処理 `const config = c.get('config')` を消した -->
<!-- 届く先: なし -->
ログイン画面と同意画面の URL を作る issuer を、`c.get('config')` の代わりに依存の設定から読む。値は同じである。

## edgeOf <!-- hono:oidc-provider/endpoints/handler.ts#edgeOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`setRequestContext()` が依存の隣に入れた縁の値（`ProviderEdge`）を、リクエストのコンテキストから取り出す。`Request` を受け取る利用者の関数を、ステップに渡す依存に入れないための入れ物である。入っていなければ組み立ての誤りなので、`dependenciesOf()` と同じく例外を投げる。

## isFormUrlEncoded <!-- hono:oidc-provider/endpoints/authorize/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: hono:authorize -->
`POST /authorize` の `Content-Type` を、ほかのエンドポイントの解析のステップと同じく、メディアタイプが `application/x-www-form-urlencoded` と一致するかで確かめる。今までの前方一致（`startsWith()`）は、`application/x-www-form-urlencodedx` のような別のメディアタイプや、2 つの `Content-Type` ヘッダーを並べた値も通していた（`main` からあった誤り）。大文字と小文字、前後の空白、`; charset=UTF-8` のようなパラメータは今までどおり無視する。Next.js の今までの `POST()`（`http.ts` の `isFormUrlEncoded()`）も一致で比べていた。

## buildErrorResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#buildErrorResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のファイルにある関数。エラーの認可レスポンスを、リクエストが求めたレスポンスモード（JARM、`form_post`、フラグメント）か、無ければクエリ（`plainQueryResponse()`）で組み立てる。今までの `route.ts` の `errorRedirect()` と `redirectToClient()` に当たる。`error_description` から使えない文字を除くことは同じだが、クエリには値が空文字列のパラメータ（空の `state`）を入れない（RFC 6749 §3.1。同意の判断と Hono と同じ）。

## buildSuccessResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#buildSuccessResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のファイルにある関数。認可コードの認可レスポンスを、リクエストが求めたレスポンスモードか、無ければクエリで組み立てる。今までの `route.ts` の `successRedirect()` に当たる。クエリには、値が空文字列のパラメータ（空の `state`）を入れなくなる（RFC 6749 §3.1）。

## isAuthorizationRequestParams <!-- nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#isAuthorizationRequestParams -->

<!-- 自動要約: app/authorize/route.ts から移した / 宣言（引数か戻り値の型）を変えた / 処理 `const p = params as Record<string, unknown>` を足した / `return typeof p['client_id'] === 'string'`: 式を書き換えた -->
<!-- 届く先: nextjs:authorize -->
`app/authorize/route.ts` から、Hono と同じ内容の共有のファイルに移した。`client_id` が文字列かを確かめる内容は変わらない（変数に置いてから読むだけである）。`parse-request` のステップと、PAR の `resolve-pushed-request` のステップが使う。

## authorizationHttpRequestOf <!-- nextjs:app/_oidc-provider/endpoints/authorize/request.ts#authorizationHttpRequestOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono の `endpoints/authorize/request.ts` と同じ内容の共有のマッパー（import の拡張子だけが違う）。`GET` と `POST` が受け取った `Request` から、`parse-request` のステップが読む HTTP メソッド、URL、`Content-Type` と `POST` のボディを取り出す。ボディは一度だけ読み、読めなければ `null` を返す。今までの `POST()` は `Content-Type` を確かめてからボディを読み、読めなければ Next.js の既定の 500 になっていた。これからは `Content-Type` を確かめる前に読み、読めなかったフォームの `POST` は 500 の `server_error`（JSON）になる。

## sessionRequestInputOf <!-- nextjs:app/_oidc-provider/endpoints/authorize/request.ts#sessionRequestInputOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のマッパー。`prompt=none` と SSO のブロックが、OP のセッションを探す値（`SessionRequestInput`）を取り出すのに使う。`edge` の `customSessionRequestInputOf()` が返す値に `Cookie` ヘッダーの値（`cookie`）を重ねるので、アプリの関数は `cookie` を置き換えられない。生成したままの `customSessionRequestInputOf()` は空のオブジェクトを返すので、リゾルバが受け取る値は今までと同じ `{ cookie }` である。

## responseTypeHandlerOf <!-- nextjs:app/_oidc-provider/endpoints/authorize/response-type.ts#responseTypeHandlerOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のファイルにある関数。認可コードを発行するステップが、機能が応答する `response_type`（インプリシットフローとハイブリッドフロー）のハンドラを、有効な機能の `authorize.responseTypes` から探す。今までの `route.ts` は、`response_type` を見て implicit-flow と hybrid-flow の `authorize.ts` の関数を直接呼んでいた。

## completePromptNoneRequest <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[authenticate-silently]` のブロックと同じ条件と順序で、セッション、`id_token_hint`、`max_age` と同意を確かめ、当たればトランザクションを削除して同じエラー（`login_required`、`consent_required`、`server_error`）を返す。セッションを探す値は、`Request` の代わりに `sessionRequestInputOf()` が取り出した値（`SessionRequestInput`）で受け取る。

## continueToLogin <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/continue-to-login.ts#continueToLogin -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[continue-to-login]` のブロックと同じく、トランザクションの Cookie を付けてログイン画面へ進む結果を返す。画面の URL は、`route.ts` の `respond()` が `config.issuer` から作る。

## createAuthorizationTransaction <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/create-transaction.ts#createAuthorizationTransaction -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[create-transaction]` のブロックと同じキー、有効期間、`cnf`、レスポンスモードの名前でトランザクションを保存する。ストアは依存の `transactionStore`（同じ `stores.transactionStore`）である。

## issueAuthorizationCodeResponse <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までのブロックと同じ順に、トランザクションを削除し、認可コードを保存し（束縛の `cnf` を引き継ぐ）、グラントを記録する。インプリシットフローとハイブリッドフローの `response_type` には、`responseTypeHandlerOf()` で探した機能のハンドラの結果を返す。そのハンドラは、`/authorize` の初めに読み込んだ署名鍵（依存）で署名し、鍵を読み込み直さない。`route.ts` の `prompt=none` と SSO のブロックは、このステップを `await` してから返すので、発行の失敗も `[respond-error]` の結果になる。

## collectUniqueParams <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#collectUniqueParams -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップのファイルにある関数。`http.ts` の `uniqueParams()` と同じ方法で、繰り返されたパラメータを見つける（`http.ts` の関数は消した）。

## isFormUrlEncoded <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#isFormUrlEncoded -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップのファイルにある関数。今までの `POST()` が使った `http.ts` の `isFormUrlEncoded()` と同じく、メディアタイプが `application/x-www-form-urlencoded` と一致するかで確かめる（`http.ts` の関数は消した）。Hono の同じ関数も、前方一致からこの比べ方に直した。

## parseAuthorizationRequest <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `GET()` と `POST()` と同じ順に、`POST` の `Content-Type`、繰り返されたパラメータ、`client_id` を確かめ、同じ 400 の `invalid_request` を `bad_request` の結果で返す。`route.ts` の `respond()` が、今までと同じ JSON にする。

## parseAuthorizationRequestParams <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequestParams -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップのファイルにある関数。`POST` はボディから、それ以外は URL のクエリからパラメータを読む。`Content-Type` が合うのにボディが読めなかったとき（`null`）は例外を投げ、`[respond-error]` が `server_error` にする。

## resolveAuthorizationClient <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/resolve-client.ts#resolveAuthorizationClient -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[resolve-client]` のブロックと同じ確かめ方で、依存の `clientResolver`（同じリゾルバ）からクライアントを引き、登録済みのリダイレクト URI の設定の誤りを確かめる。ここで投げるエラーは、今までと同じく OP で応答する。

## resolveRedirectTarget <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/resolve-redirect-uri.ts#resolveRedirectTarget -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[resolve-redirect-uri]` のブロックと同じく `redirect_uri` を確かめ、エラーの返し先（`redirect_uri` と `state`）を決める。

## authorizationErrorOutcome <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `catch` と同じく、`redirect_uri` のある `AuthorizationError` はクライアントへのエラーの認可レスポンス、無いものは OP で応答するエラー、それ以外の例外は `server_error` の結果にする。`route.ts` の `respond()` が、今までと同じリダイレクト、OP のエラーページへの 303 か 400 の JSON、500 の JSON にする。

## reuseExistingSession <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[reuse-session]` のブロックと同じ条件で OP のセッションを再利用し、同意済みならセッションを返し（認可コードの発行へ進む）、そうでなければトランザクションの Cookie を付けて同意画面へ進む結果を返す。セッションを探す値は `SessionRequestInput` で受け取る。

## rejectCombinedPromptNone <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/validate-prompt-combination.ts#rejectCombinedPromptNone -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[validate-prompt-combination]` のブロックと同じく、ほかの値と並んだ `prompt=none` には、トランザクションを削除してから `invalid_request` のエラーの認可レスポンスを返す。

## validateAuthorizationRequestParams <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/validate-request.ts#validateAuthorizationRequestParams -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[validate-request]` のブロックと同じ core の検証を同じ順に呼び、続くステップが読む検証済みのリクエスト（`validatedRequest`）を返す。応答するレスポンスタイプは `supportedResponseTypesOf(features)` から、設定は依存の `config` から読む（どちらも同じ値）。

## verifyIdTokenHint <!-- nextjs:app/_oidc-provider/endpoints/authorize/steps/verify-id-token-hint.ts#verifyIdTokenHint -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: nextjs:authorize -->
Hono と同じ内容の共有のステップ。今までの `[verify-id-token-hint]` のブロックと同じく、`prompt` によらず `id_token_hint` を検証し、失敗すればトランザクションを削除して `login_required` のエラーの認可レスポンスを返す。検証に使う JWK Set は依存から作る（同じ鍵）。

## validateDpopJktParameter <!-- nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-jkt.ts#validateDpopJktParameter -->

<!-- 自動要約: app/_oidc-provider/features/dpop/authorize.ts から移した / 宣言を `validateDpopJktParameter(request, requestParams, requestObjectClaims)` から `validateDpopJktParameter(validatedRequest, params, requestObjectClaims)` に変えた / 処理 `const value = requestObjectClaims !== undefined &…`: `requestParams` を `params` に変えた / `throw AuthorizationError(invalid_request)`: 引数 `validatedRequest.redirectUri` を足した / `throw AuthorizationError(invalid_request)`: 引数 `validatedRequest.state` を足した / `throw AuthorizationError(invalid_request)`: 引数 `request.redirectUri` を消した -->
<!-- 届く先: nextjs:authorize -->
`features/dpop/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[validate-dpop-jkt]` のブロックが呼ぶ。エラーの返し先を、ブロックが組み立てていた値の代わりに、検証済みのリクエスト（`validatedRequest`）の `redirectUri` と `state` から読む。値は同じなので、確かめる内容とエラーは変わらない。

## responseTypesOf <!-- nextjs:app/_oidc-provider/features/feature.ts#responseTypesOf -->

<!-- 自動要約: app/_oidc-provider/feature.ts から移した / 宣言（引数か戻り値の型）を変えた / `return features.flatMap((…) => …)`: 式を書き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:discovery, nextjs:authorize, nextjs:register -->
機能の `authorize.responseTypes` が、`response_type` の名前の代わりにハンドラ（`AuthorizationResponseTypeHandler`）を持つようになったので、ハンドラの `names` を並べて返す。implicit-flow と hybrid-flow のハンドラは今までと同じ定数（`IMPLICIT_RESPONSE_TYPES` と `HYBRID_RESPONSE_TYPES`）を持つので、返す名前と順序は変わらない。discovery の `response_types_supported` と、クライアント登録が受け付ける値も変わらない。

## validateHybridRequest <!-- nextjs:app/_oidc-provider/features/hybrid-flow/steps/validate-hybrid-request.ts#validateHybridRequest -->

<!-- 自動要約: app/_oidc-provider/features/hybrid-flow/authorize.ts から移した / 宣言を `validateHybridRequest(request, params, responseMode)` から `validateHybridRequest(validatedRequest, params, responseMode)` に変えた / 条件 `!isHybridResponseType(validatedRequest.responseTy…`: `request` を `validatedRequest` に変えた / `isHybridResponseType()` の呼び出し: 引数の `request` を `validatedRequest` に変えた / 処理 `const { redirectUri, state } = validatedRequest`: `request` を `validatedRequest` に変えた / `requireHybridNonce()` の呼び出し: 引数 `validatedRequest.responseType` を足した -->
<!-- 届く先: nextjs:authorize -->
`features/hybrid-flow/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[validate-hybrid-request]` のブロックが呼ぶ。レスポンスタイプとエラーの返し先を、検証済みのリクエスト（`validatedRequest`）から読む。同じ値なので、確かめる内容とエラーは変わらない。

## validateImplicitRequest <!-- nextjs:app/_oidc-provider/features/implicit-flow/steps/validate-implicit-request.ts#validateImplicitRequest -->

<!-- 自動要約: app/_oidc-provider/features/implicit-flow/authorize.ts から移した / 宣言を `validateImplicitRequest(request, params, client, responseMode)` から `validateImplicitRequest(validatedRequest, params, client, responseMode)` に変えた / 条件 `!isImplicitResponseType(validatedRequest.response…`: `request` を `validatedRequest` に変えた / `isImplicitResponseType()` の呼び出し: 引数の `request` を `validatedRequest` に変えた / 処理 `const { redirectUri, state } = validatedRequest`: `request` を `validatedRequest` に変えた / `requireNonce()` の呼び出し: 引数の `request` を `validatedRequest` に変えた -->
<!-- 届く先: nextjs:authorize -->
`features/implicit-flow/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[validate-implicit-request]` のブロックが呼ぶ。レスポンスタイプ、`nonce` とエラーの返し先を、検証済みのリクエスト（`validatedRequest`）から読む。同じ値なので、確かめる内容とエラーは変わらない。

## resolveJarmResponseContext <!-- nextjs:app/_oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts#resolveJarmResponseContext -->

<!-- 自動要約: app/_oidc-provider/features/jarm/authorize.ts から移した / 宣言を `resolveJarmResponseContext(params, client, redirectUri, state, issuer, keys)` から `resolveJarmResponseContext(deps, params, client, redirectUri, state, issuer)` に変えた / `return jarmResponseMode({ issuer, clientId, signi…`: 引数の `keys` を `deps` に変えた / `selectJarmSigningKey()` の呼び出し: 引数の `keys` を `deps` に変えた / `jarmResponseMode()` の呼び出し: 引数の `keys` を `deps` に変えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize -->
`features/jarm/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[resolve-jarm-response-mode]` のブロックが呼ぶ。署名鍵を、`route.ts` が読み込んだ鍵の代わりに依存の `signingKeys`（同じ汎用の鍵）から選ぶので、選ぶ RS256 の鍵と、鍵が無いときのエラーは変わらない。

## resolvePushedAuthorizationRequest <!-- nextjs:app/_oidc-provider/features/par/steps/resolve-pushed-request.ts#resolvePushedAuthorizationRequest -->

<!-- 自動要約: app/_oidc-provider/features/par/authorize.ts から移した / 宣言を `resolvePushedAuthorizationRequest(params)` から `resolvePushedAuthorizationRequest(deps, params)` に変えた / `resolvePushedRequestUri()` の呼び出し: 引数の `deps.` を足した / 条件 `!isAuthorizationRequestParams(pushedParams)`: 式を書き換えた / `isAuthorizationRequestParams()` の呼び出し を足した / `return pushedParams`: `as AuthorizationRequestInput` を消した -->
<!-- 届く先: nextjs:authorize -->
`features/par/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[resolve-pushed-request]` のブロックが呼ぶ。プッシュされたリクエストを、モジュール変数の代わりに依存の `parStore`（同じストア）から取り出し、`client_id` があるかを `isAuthorizationRequestParams()` で確かめる。確かめる内容とエラーは変わらない。

## fetchRequestUri <!-- nextjs:app/_oidc-provider/features/request-object/steps/fetch-request-uri.ts#fetchRequestUri -->

<!-- 自動要約: app/_oidc-provider/features/request-object/authorize.ts から移した / 宣言を `fetchRequestUri(params, client)` から `fetchRequestUri(deps, params, client)` に変えた / 処理 `const { config, outboundFetch } = deps` を足した / `return resolved as AuthorizationRequestInput`: `Params` を `AuthorizationRequestInput` に変えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize -->
`features/request-object/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[fetch-request-uri]` のブロックが呼ぶ。設定と `outboundFetch` を、モジュール変数の代わりに依存から読む（同じ値）。取得する URL、制限とエラーは変わらない。

## resolveRequestObject <!-- nextjs:app/_oidc-provider/features/request-object/steps/resolve-request-object.ts#resolveRequestObject -->

<!-- 自動要約: app/_oidc-provider/features/request-object/authorize.ts から移した / 宣言を `resolveRequestObject(params, client)` から `resolveRequestObject(deps, params, client)` に変えた / 処理 `const { config } = deps` を足した / `getClientKeyResolver()` の呼び出し を `getClientKeyResolver()` の呼び出し に置き換えた / JSDoc を変えた -->
<!-- 届く先: nextjs:authorize -->
`features/request-object/authorize.ts` から、Hono と同じ内容の共有のステップに移した。`[resolve-request-object]` のブロックが呼ぶ。設定と、署名を検証する鍵のリゾルバ（`getClientKeyResolver(deps)`）を依存から得る。`jwks_uri` の鍵のキャッシュはプロセスに一つなので、リクエストごとの依存を渡してもキャッシュは変わらない。

## customSessionRequestInputOf <!-- nextjs:app/_oidc-provider/provider.ts#customSessionRequestInputOf -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono の `createApp()` のオプション `customSessionRequestInputOf` に当たる、Next.js の生成コードの関数。`SessionRequestInput` に項目を足したら、その値を `Request` から取り出して返す。生成したままでは空のオブジェクトを返すので、セッションを探す値は今までと同じ `Cookie` ヘッダーだけである。`prompt=none` と SSO のブロックがどちらも呼ぶので、`prompt=none` でないリクエストでは 2 回呼ばれる。ボディを読まず、例外を投げないようにする（JSDoc に書いた）。

## GET <!-- nextjs:app/authorize/route.ts#GET -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `return handleAuthorizationRequest(request)`: `authorize()` を `handleAuthorizationRequest()` に置き換えた / `return handleAuthorizationRequest(request)`: 引数 `uniqueParams(request.nextUrl.searchPara…` を消した / `uniqueParams()` の呼び出し を `handleAuthorizationRequest()` の呼び出し に置き換えた / `authorize()` の呼び出し を消した -->
<!-- 届く先: なし -->
`handleAuthorizationRequest()` に渡すだけにした。パラメータは、今までのように `GET()` が読んで `authorize()` に渡す代わりに、共有の `parse-request` のステップが `Request` から読む。

## POST <!-- nextjs:app/authorize/route.ts#POST -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / `return handleAuthorizationRequest(request)`: `authorize()` を `handleAuthorizationRequest()` に置き換えた / `return handleAuthorizationRequest(request)`: 引数 `uniqueParams(new URLSearchParams(await …` を消した / `uniqueParams()` の呼び出し を `handleAuthorizationRequest()` の呼び出し に置き換えた / `authorize()` の呼び出し を消した / 条件 `!isFormUrlEncoded(request)` を消した -->
<!-- 届く先: なし -->
`GET()` と同じく `handleAuthorizationRequest()` に渡すだけにした。`Content-Type` の確認とボディの読み込みは、共有のマッパーと `parse-request` のステップが行う。依存を先に受け取るので、署名鍵を読み込めないときは、`Content-Type` が違うリクエストにも 503 で応答する（changeset に書いた）。

## handleAuthorizationRequest <!-- nextjs:app/authorize/route.ts#handleAuthorizationRequest -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
`GET` と `POST` の縁。`provider.ts` の `dependencies()` で依存を受け取り（読み込めなければ 503）、`authorize(deps, request, edge)` の結果を `respond()` で HTTP の応答にする。Hono の `page.ts` の `handleAuthorizationRequest()` に当たる。

## respond <!-- nextjs:app/authorize/route.ts#respond -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono の `page.ts` の `respond()` に当たる縁の関数。結果の種類ごとに、今までの `route.ts` と同じ応答にする。`bad_request` は 400 の JSON、認可レスポンスは `respondToClient()`、ログイン画面と同意画面へはトランザクションの Cookie を付けた 302、OP で応答するエラーは `Accept` が JSON を含めば 400 の JSON、そうでなければ OP のエラーページへの 303、それ以外は 500 の `server_error` の JSON である。

## screenUrl <!-- nextjs:app/authorize/route.ts#screenUrl -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono の `page.ts` の `screenUrl()` と同じく、ログイン画面と同意画面の URL を、リクエストの URL ではなく依存の `config.issuer` から作る。送信者が `Host` ヘッダーでリダイレクト先のオリジンを選べないようにするためである（RFC 9700 §2.1）。今までの `route.ts` も `config.issuer` から作っていた。

## authorize <!-- nextjs:app/authorize/route.ts#authorize -->

<!-- 自動要約: 宣言を `authorize(request, parsed)` から `authorize(deps, request, edge)` に変えた / 処理 `let responseMode` を足した / 処理 `const issuer = deps.config.issuer` を足した / ステップ「認可リクエストを解析する」 を足した / `resolvePushedAuthorizationRequest()` の呼び出し を `resolvePushedAuthorizationRequest()` の呼び出し に置き換えた / `resolveClientForAuthorization()` の呼び出し を `resolveAuthorizationClient()` の呼び出し に置き換えた -->
<!-- 届く先: nextjs:authorize -->
Next.js の認可エンドポイントを、Hono の `processAuthorizationRequest()` と同じブロックで動かす。ブロックは同じ目印を同じ順に並べ、共有のステップ（`_oidc-provider/endpoints/authorize/steps/` と各機能の `steps/`）を呼ぶ。今までこの関数の中にあった処理は、そのステップに移した。リクエストの値は `request.ts` のマッパーで取り出し、結果（`AuthorizationOutcome`）を返して、応答は `respond()` が作る。`prompt=none` と SSO のブロックは、認可コードを発行するステップを `await` してから返す。待たずに返すと、発行の失敗が `catch`（`[respond-error]`）に届かないためである。応答の違い（署名鍵を読み込めないときの 503、ボディを読めないフォームの `POST` への 500 の JSON、空の `state` を返さないこと）は changeset に書いた。

## consentScreenUrl <!-- hono:oidc-provider/endpoints/login/page.tsx#consentScreenUrl -->

<!-- 自動要約: 宣言を `consentScreenUrl(c, transactionId)` から `consentScreenUrl(deps, transactionId)` に変えた / `return new URL(…).toString()`: `deps.` を足した / 処理 `const config = c.get('config')` を消した -->
<!-- 届く先: なし -->
ログインの後に移る同意画面の URL を、リクエストコンテキストに一つずつ入れた値（`c.get('config')`）ではなく、依存の `config` から作る。依存の値を `c.get()` で読む本番のコードはここが最後で、`setRequestContext()` が依存の値を一つずつ `c.set()` で入れるのをやめる前に移した。`POST /login` と Google でのログインのコールバックは、ステップに渡したのと同じ依存（`dependenciesOf(c)`）を渡す。URL は今までどおり設定の `issuer` から作り、リクエストの URL（`Host` ヘッダー）は使わない（RFC 9700 §2.1）。関数がリクエストを受け取らなくなったので、別のホストに送ったログインでも `issuer` の同意画面へリダイレクトすることは、`POST /login` のテストで確かめる。

## setRequestContext <!-- hono:oidc-provider/app.ts#setRequestContext -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / 処理 `let signingKeys`: `SigningKey[]` を `ProviderSigningKeys` に変えた / `options.signingKeyProvider.getSigningKeys()` の呼び出し を `loadSigningKeys()` の呼び出し に置き換えた / 処理 `const idProvider = options.idTokenSigningKeyProvi…` を消した / `idProvider.getSigningKeys()` の呼び出し を消した / 処理 `const uiProvider = options.userinfoSigningKeyProv…` を消した -->
<!-- 届く先: なし -->
組み立てを `createProviderDependencies()` に任せ、結果を `c.set('provider', …)` で一つにまとめて入れる。
依存の値は、今までのように名前ごとには入れない。ステップと画面は依存を引数で受け取り、ハンドラーは `dependenciesOf(c)` で取り出すので、名前ごとの値を `c.get()` で読むコードは残っていない。生成した後のコードが `c.get('config')` のように名前で読んでいたら、依存から読むよう書き換える（changeset に書いた）。
署名鍵を読めないときに何も入れずに 503 を返す振る舞いは変えない。
依存の隣に、縁だけが使う値（`ProviderEdge`）を `c.set('providerEdge', …)` で入れる。`Request` を受け取る利用者の関数（`customSessionRequestInputOf`）を、共有のステップに渡す依存に入れないためである。
`OidcProviderOptions` の代わりに `CreateAppOptions` を受け取る。`SessionRequestInput` に項目を足したのに、それを取り出す `customSessionRequestInputOf` を渡さない呼び出しを、型検査で落とすためである。

## step <!-- hono:oidc-provider/endpoints/step.ts#step -->

<!-- 自動要約: 宣言（引数か戻り値の型）を変えた / JSDoc を変えた -->
<!-- 届く先: なし -->
ステップの説明から手書きの `calls` を消し、`StepMeta` からも `calls` を消した。ステップが依存から呼ぶ resolver や store のメソッドは型の付いた呼び出しになり、地図はステップのソースからたどれるので、手で並べる必要がなくなった。`calls` を型から消すだけでは、`step<const M extends StepMeta>(meta: M)` は型引数の推論で余分な項目を受け入れてしまう。そのため引数の型を `M & Record<Exclude<keyof M, keyof StepMeta>, never>` にして、`StepMeta` に無い項目（`calls` や書き損じた項目名）を型検査で落とす。実行時には何もしないので、振る舞いは変わらない。

## createDatabase <!-- nextjs:app/_oidc-provider/db/memory/database.ts#createDatabase -->

<!-- 自動要約: 宣言を `createDatabase()` から `createDatabase(_c)` に変えた / JSDoc を変えた -->
<!-- 届く先: なし -->
メモリのデータベースは共有ファイルなので、両方のツリーで同じ中身にした（lint-layers の shared-file-differs）。Hono の縁は、ほかの種類のデータベースと同じようにリクエストコンテキストを渡して呼ぶので、Hono に合わせて使わない引数を一つ受け取る形にした。Next.js の縁は今までどおり引数なしで呼ぶ。説明も、どのフレームワークでも当てはまる文にした。

## dpopNonceKeyOf <!-- hono:oidc-provider/features/dpop/nonce.ts#dpopNonceKeyOf -->

<!-- 自動要約: `return (keyRegistry.__oidcDpopNonceKey ??= import…`: 式を書き換えた / 条件 `keyRegistry.__oidcDpopNonceKey` を足した / 条件 `instanceDpopNonceKey` を消した / JSDoc を変えた -->
<!-- 届く先: hono:token, hono:userinfo, hono:par -->
秘密を設定しないときの鍵を、モジュールの変数ではなく `globalThis.__oidcDpopNonceKey` に置くようにした。nonce.ts は共有ファイルなので両方のツリーで同じ中身にし、Next.js がモジュールを層ごとに読み込んでも同じ鍵を使うための置き場所（今までの Next.js の `shared()`）に、Hono もそろえた。鍵は今までどおり最初の呼び出しで作るので、乱数を作れるのはリクエストの中だけの Cloudflare Workers でも、モジュールを読み込んだときには作らない。Hono では一つのモジュールを一度だけ読み込むので、振る舞いは変わらない。モジュールを読み込み直しても同じ鍵を使うことは、nonce.test.ts の読み込み直しのテストで確かめる。

## dpopNonceKeyOf <!-- nextjs:app/_oidc-provider/features/dpop/nonce.ts#dpopNonceKeyOf -->

<!-- 自動要約: `return (keyRegistry.__oidcDpopNonceKey ??= import…`: `shared` を消した / `return (keyRegistry.__oidcDpopNonceKey ??= import…`: `'dpopNonceKey', () =>` を `keyRegistry.__oidcDpopNonceKey ??=` に変えた / `return (keyRegistry.__oidcDpopNonceKey ??= import…`: `,` を足した / 条件 `keyRegistry.__oidcDpopNonceKey` を足した / `> …)()` の呼び出し を消した / JSDoc を変えた -->
<!-- 届く先: nextjs:token, nextjs:userinfo, nextjs:par -->
秘密を設定しないときの鍵を、`shared('dpopNonceKey', …)` の代わりに `globalThis.__oidcDpopNonceKey` に直接置くようにした。Next.js だけにあった `shared()`（shared.ts）を消し、nonce.ts を Hono と同じ中身の共有ファイルにするためである。置き場所が `globalThis` であることは変わらないので、モジュールの層ごとに読み込んでも、開発サーバーが読み込み直しても、同じプロセスでは同じ鍵を使う。鍵を最初の呼び出しで作ることも変わらない。

## extendDynamicClientRegistrationConfig <!-- hono:oidc-provider/features/dynamic-client-registration/config.ts#extendDynamicClientRegistrationConfig -->

<!-- 自動要約: 宣言を `extendDynamicClientRegistrationConfig(base, additions)` から `extendDynamicClientRegistrationConfig(additions)` に変えた / `Object.assign()` の呼び出し を足した / 処理 `終わり` を足した / 処理 `const { tokenEndpointAuthMethods, grantTypes, jwk…` を消した / 処理 `const config = { ...base }` を消した / 繰り返し `for (const [name, value] of Object.entries(replac…` を消した -->
<!-- 届く先: なし -->
Hono の `extendDynamicClientRegistrationConfig(base, additions)` は新しい設定を返す関数で、Next.js の同じ名前の関数はプロセスの設定をその場で書き換える関数だった。同じ名前で引数も振る舞いも違っていたので、config.ts を両方の生成コードで同じ共有ファイルにするとき、どちらかにそろえる必要があった。新しい設定を返す処理は `mergeDynamicClientRegistrationConfig()` に移し、この名前は Next.js と同じく、`globalThis` に置いたプロセスに 1 つの設定を書き換える関数にした。Next.js の利用者が `instrumentation.ts` から呼ぶ名前と使い方を変えないためである。`createApp()` / `applyOidc()` の `dynamicClientRegistration` オプションは今までどおり feature.ts が重ねるので、Hono・Express・Fastify で影響を受けるのは、生成した後のコードでこの関数を直接呼んでいた場合だけである（changeset に書き換え方を書いた）。

## mergeDynamicClientRegistrationConfig <!-- hono:oidc-provider/features/dynamic-client-registration/config.ts#mergeDynamicClientRegistrationConfig -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
Hono の旧 `extendDynamicClientRegistrationConfig(base, additions)` の中身を、名前を変えて移した。振る舞いは変わらない（`base` を書き換えず、一覧と表には重複なく追加し、ほかの項目は `undefined` でない値で置き換える）。feature.ts の `context` が、`createApp()` / `applyOidc()` の `dynamicClientRegistration` オプションを、依存を組み立てるたびにこれで設定に重ねる。

## extendDynamicClientRegistrationConfig <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/config.ts#extendDynamicClientRegistrationConfig -->

<!-- 自動要約: `Object.assign()` の呼び出し を足した / 処理 `const { tokenEndpointAuthMethods, grantTypes, jwk…` を消した / 処理 `const config = dynamicClientRegistrationConfig` を消した / 繰り返し `for (const [name, value] of Object.entries(replac…` を消した / 処理 `config.tokenEndpointAuthMethods = […]` を消した / 処理 `config.grantTypes = […]` を消した -->
<!-- 届く先: なし -->
重ね方を `mergeDynamicClientRegistrationConfig()` に任せ、その結果を `Object.assign()` でプロセスの設定に写すようにした。追加と置き換えの規則を一か所に置き、config.ts を Hono と同じ共有ファイルにするためである。振る舞いは変わらない。今までどおり `dynamicClientRegistrationConfig` のオブジェクトをその場で書き換え、アプリが起動するところ（`instrumentation.ts`）で呼ぶ。

## mergeDynamicClientRegistrationConfig <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/config.ts#mergeDynamicClientRegistrationConfig -->

<!-- 自動要約: 関数を足した -->
<!-- 届く先: なし -->
config.ts が Hono と同じ共有ファイルになったので、Hono で `createApp()` / `applyOidc()` のオプションを重ねる関数が Next.js にも入った。Next.js では `extendDynamicClientRegistrationConfig()` がこれを使う。
