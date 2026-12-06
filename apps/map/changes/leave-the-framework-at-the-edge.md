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

## verifyIdTokenHint <!-- hono:oidc-provider/endpoints/authorize/steps/verify-id-token-hint.ts#verifyIdTokenHint -->

<!-- 自動要約: `idTokenHintJwks()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した / 条件 `jwks === undefined` を消した / JSDoc を変えた -->
<!-- 届く先: hono:authorize -->
`idTokenHintJwks()` に依存を渡す。
このステップはまだ `c` を受け取るので、`dependenciesOf(c)` で渡す。
依存の組み立てが ID トークンの署名鍵を必ず入れ、`idTokenHintJwks()` が鍵の集合を必ず返すようになったので、鍵が無いときの分岐（`jwksProvider is not configured`）は起きなくなり、消した。
その分岐だけを確かめていたテストも消し、鍵の集合を読めないときのテストは `jwksProvider` をオプションで渡す形に変えた。

## authenticateTokenClient <!-- hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient -->

<!-- 自動要約: `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:token -->
共有の `verifyPresentedClientCredential()` が依存を受け取るようになったので、トークンエンドポイントを依存の上で動かすまでの間、`dependenciesOf(c)` で渡す。

<!-- 関連するテスト（153）: should authenticate a client_secret_basic client and return its registration and client_id / should authenticate a client_secret_post client from the client_id and client_secret of the body / should authenticate a public client registered with none from its client_id / should reject a request without client credentials with invalid_client / should reject an unregistered client_id with invalid_client / should reject a wrong client_secret with invalid_client / should reject client_secret_post from a client registered only for client_secret_basic with invalid_client / should reject a client_secret in both the Authorization header and the body with invalid_request / should answer 405 with Allow: POST for GET /token / should answer the preflight of /token with the protected policy ほか 143。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアントの認証の結果は変わらないので、既存のテストは移す前と同じ結果を返すことの確かめに使う。

## authenticateCibaClient <!-- hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient -->

<!-- 自動要約: `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:backchannel-authentication -->
共有の `verifyPresentedClientCredential()` が依存を受け取るようになったので、`dependenciesOf(c)` で渡す。
このエンドポイントのステップを依存の上に移すまでの、移行の形である。

<!-- 関連するテスト（17）: should return the registered client for a valid client_secret_basic secret / should return the registered client for a valid client_secret_post secret / should reject a wrong secret with invalid_client and status 401 / should reject a confidential client that presents no secret with invalid_client / should reject a Basic header together with a posted secret with invalid_request / should return the registered client for a client assertion for the backchannel authentication endpoint / should reject a client assertion for the token endpoint with invalid_client / should acknowledge a request for a known user with an auth_req_id it can poll with / should answer a wrong client secret with 401 invalid_client and WWW-Authenticate / should answer a login_hint that matches no user with 400 unknown_user_id ほか 7。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアントの認証の結果は変わらないので、既存のテストは移す前と同じ結果を返すことの確かめに使う。

## authenticateDeviceClient <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient -->

<!-- 自動要約: `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:device-authorization -->
共有の `verifyPresentedClientCredential()` が依存を受け取るようになったので、`dependenciesOf(c)` で渡す。
このエンドポイントのステップを依存の上に移すまでの、移行の形である。

<!-- 関連するテスト（21）: should return the registered client for a valid client_secret_basic secret / should return a public client that presents only its client_id / should reject a wrong secret with invalid_client and status 401 / should reject an unknown client_id with invalid_client / should reject client_secret_post for a client registered only for client_secret_basic / should return the registered client for a client assertion for the device authorization endpoint / should reject a client assertion for the token endpoint with invalid_client / should answer a registered device client with a device_code and user_code it can use / should answer a request without the openid scope with a device_code for that scope / should answer a request without the openid scope with 400 invalid_scope when requireOpenIdScope is set ほか 11。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアントの認証の結果は変わらないので、既存のテストは移す前と同じ結果を返すことの確かめに使う。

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

## bindPushedDpopKey <!-- hono:oidc-provider/features/dpop/steps/bind-pushed-dpop-key.ts#bindPushedDpopKey -->

<!-- 自動要約: `verifyDpopRequestProof()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:par -->
`verifyDpopRequestProof()` が依存を受け取るようになったので、PAR のブロックを依存の上に移すまでの間、`dependenciesOf(c)` で渡す。

<!-- 関連するテスト（42）: should store the pushed request with the key of the DPoP proof as its dpop_jkt / should bind the code issued for the request_uri to the key of the DPoP proof of the pushed request / should accept a pushed dpop_jkt of the key of the DPoP proof / should replace an empty pushed dpop_jkt with the key of the DPoP proof / should reject a pushed dpop_jkt of another key than the DPoP proof, and store nothing / should reject a DPoP proof made for another endpoint, and store nothing / should reject a pushed request with two DPoP headers / should reject a pushed dpop_jkt that is not a thumbprint, and store nothing / should reject a pushed dpop_jkt that is not a thumbprint before it checks the DPoP proof, and remember no jti / should remember no jti of a good proof sent with a pushed request that fails client authentication ほか 32。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: PAR の応答は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## readDpopUserInfoRequest <!-- hono:oidc-provider/features/dpop/steps/read-dpop-access-token.ts#readDpopUserInfoRequest -->

<!-- 自動要約: `verifyDpopRequestProof()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:userinfo -->
`verifyDpopRequestProof()` が依存を受け取るようになったので、UserInfo のブロックを依存の上に移すまでの間、`dependenciesOf(c)` で渡す。

<!-- 関連するテスト（67）: should add the DPoP challenge to a request that does not use the DPoP scheme, and leave its token to the Bearer step / should answer a request without a token with the Bearer and the DPoP challenge, neither with an error / should answer an unknown Bearer token with the error in the Bearer challenge and the DPoP challenge without it / should answer a Bearer token sent in the header and in the form body with the error in the Bearer challenge alone / should reject a token sent in a %s and a %s Authorization field with 400 and the error in both challenges / should answer a DPoP-bound token presented with the DPoP scheme and a proof of its key / should read the DPoP scheme in any letter case / should accept the DPoP scheme on a form POST, with the proof bound to POST / should reject the DPoP scheme without a proof, with the error in the DPoP challenge / should reject a proof with %s ほか 57。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: UserInfo の応答は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## requireTokenDpopNonce <!-- hono:oidc-provider/features/dpop/steps/require-dpop-nonce.ts#requireTokenDpopNonce -->

<!-- 自動要約: 処理 `const responseHeaders = {}` を足した / `requireDpopNonce()` を `c.set()` に置き換えた / `c.set()` の呼び出し: 引数 `'dpopNonceCheckedAt'` を足した / `c.set()` の呼び出し: 引数 `await requireDpopNonce(dependenciesOf(c…` を足した / `c.set()` の呼び出し: 引数 `c` を消した / `c.set()` の呼び出し: 引数 `server` を消した -->
<!-- 届く先: hono:token -->
`requireDpopNonce()` が次の nonce をレスポンスヘッダーに入れ、受け付けた時刻を返すようになったので、トークンエンドポイントを依存の上で動かすまでの間、その二つをリクエストコンテキストに写す。
nonce は拒否するときも付くよう、`finally` で写す。

<!-- 関連するテスト（145）: should answer 405 with Allow: POST for GET /token / should answer the preflight of /token with the protected policy / should serve the token endpoint of the provider / should bring the method enforcement of the provider onto its paths / should exchange the code for an access token, an ID Token and a refresh token / should exchange a code without the openid scope for an access token without an ID Token / should reject a replayed code with invalid_grant and revoke the tokens issued from it / should answer a wrong client_secret with 401 invalid_client and leave the code unused / should answer an access token whose subject is the client / should issue a token the UserInfo endpoint refuses with insufficient_scope ほか 135。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: トークンエンドポイントの応答（`DPoP-Nonce` の有無を含む）は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## requirePushedDpopNonce <!-- hono:oidc-provider/features/dpop/steps/require-pushed-dpop-nonce.ts#requirePushedDpopNonce -->

<!-- 自動要約: 処理 `const responseHeaders = {}` を足した / 例外の捕捉 を足した / `await requireDpopNonce()` の呼び出し を消した / JSDoc を変えた -->
<!-- 届く先: hono:par -->
`requireDpopNonce()` が次の nonce をレスポンスヘッダーに入れ、受け付けた時刻を返すようになったので、PAR のブロックを依存の上に移すまでの間、その二つをリクエストコンテキストに写す。
拒否するレスポンスはこの関数が組み立てるので、nonce はそれより前に写す。

<!-- 関連するテスト（40）: should store the pushed request with the key of the DPoP proof as its dpop_jkt / should bind the code issued for the request_uri to the key of the DPoP proof of the pushed request / should accept a pushed dpop_jkt of the key of the DPoP proof / should replace an empty pushed dpop_jkt with the key of the DPoP proof / should reject a pushed dpop_jkt of another key than the DPoP proof, and store nothing / should reject a DPoP proof made for another endpoint, and store nothing / should reject a pushed request with two DPoP headers / should reject a pushed dpop_jkt that is not a thumbprint, and store nothing / should reject a pushed dpop_jkt that is not a thumbprint before it checks the DPoP proof, and remember no jti / should remember no jti of a good proof sent with a pushed request that fails client authentication ほか 30。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: PAR の応答（`DPoP-Nonce` の有無を含む）は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## verifyDpopTokenRequest <!-- hono:oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest -->

<!-- 自動要約: `verifyDpopRequestProof()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:token -->
`verifyDpopRequestProof()` が依存を受け取るようになったので、トークンエンドポイントを依存の上で動かすまでの間、`dependenciesOf(c)` で渡す。

<!-- 関連するテスト（146）: should answer the authorization code request of Figure 5 with a DPoP access token and a refresh token bound to the key of Figure 9 / should answer the refresh request of Figure 7 with a DPoP access token and a rotated refresh token bound to the key of Figure 9 / should keep issuing Bearer tokens to a request without a DPoP proof / should bind an opaque access token through its stored record / should leave the refresh token of a confidential client unbound / should bind the access token of the client_credentials grant / should hand the binding to the step of every grant a feature answers, and none to the ID-JAG issuance / should hand a public client the binding of its refresh token too / should reject a %s request without a DPoP proof before any grant step, and leave the code and the refresh token unused / should answer a %s request with a DPoP proof with a DPoP access token ほか 136。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: トークンエンドポイントの応答は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## issueIdJag <!-- hono:oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#issueIdJag -->

<!-- 自動要約: `idTokenHintJwks()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した / 条件 `idJagJwks === undefined` を消した -->
<!-- 届く先: hono:token -->
`idTokenHintJwks()` に依存を渡す。
`idTokenHintJwks()` が鍵の集合を必ず返すようになったので、鍵が無いときに投げる分岐は消した。

<!-- 関連するテスト（155）: should leave a request that does not ask for an ID-JAG to the next step / should answer a signed ID-JAG for the audience in a no-store token response / should reject an ID Token issued to another client or signed by another key with invalid_request / should reject an audience that is not in allowedAudiences with invalid_target / should reject a client that is not registered for the token-exchange grant with unauthorized_client / should answer server_error when no RS256 signing key is registered / should accept a refresh token as the subject while its login session lives, and refuse it after logout / should reject a refresh token subject with invalid_request when allowRefreshTokenSubjects is off / should reject an actor_token with invalid_request while allowActorTokens is off / should record the actor of an ID Token actor_token as the act claim when allowActorTokens is on ほか 145。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 消した分岐を確かめるテストは無く、ID-JAG の応答は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## authenticateIntrospectionClient <!-- hono:oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient -->

<!-- 自動要約: `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:introspection -->
共有の `verifyPresentedClientCredential()` が依存を受け取るようになったので、`dependenciesOf(c)` で渡す。
このエンドポイントのステップを依存の上に移すまでの、移行の形である。

<!-- 関連するテスト（28）: should return the client_id of a client authenticated with client_secret_basic / should return the client_id of a client authenticated with client_secret_post / should reject a wrong client_secret with invalid_client / should reject an unknown client with invalid_client / should reject the Basic header combined with a client_secret in the body with invalid_request / should return the client_id of a client authenticated with a client assertion for the introspection endpoint / should reject a client assertion for the token endpoint with invalid_client / should reject a client registered with none with invalid_client / should apply corsOrigins to an endpoint a feature registered as protected / should mount the endpoints of the enabled features ほか 18。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアントの認証の結果は変わらないので、既存のテストは移す前と同じ結果を返すことの確かめに使う。

## authenticatePushingClient <!-- hono:oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient -->

<!-- 自動要約: `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:par -->
共有の `verifyPresentedClientCredential()` が依存を受け取るようになったので、`dependenciesOf(c)` で渡す。
このエンドポイントのステップを依存の上に移すまでの、移行の形である。

<!-- 関連するテスト（49）: should pin the pushed client_id to the client of the Basic header when the body omits it / should authenticate a client_secret_post client and keep its parameters / should identify a public client by its client_id alone / should reject a wrong client_secret with a 401 invalid_client / should authenticate a client assertion for the PAR endpoint and leave it out of the pushed parameters / should reject a client assertion signed with another key with a 401 invalid_client / should reject a client assertion for the token endpoint / should reject a pushed request_uri with invalid_request / should reject a pushed Request Object with invalid_request / should store the pushed request with the key of the DPoP proof as its dpop_jkt ほか 39。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアントの認証の結果は変わらないので、既存のテストは移す前と同じ結果を返すことの確かめに使う。

## resolveRequestObject <!-- hono:oidc-provider/features/request-object/steps/resolve-request-object.ts#resolveRequestObject -->

<!-- 自動要約: `getClientKeyResolver()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:authorize -->
`getClientKeyResolver()` に依存を渡す。
このステップはまだ `c` を受け取るので、`dependenciesOf(c)` で渡す。
テストは、`outboundFetch` を組み立ての後に `c.set()` で差し替えず、オプションで渡す形に変えた。
ステップが読む依存は、組み立てのときに決まるためである。

## authenticateRevocationClient <!-- hono:oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient -->

<!-- 自動要約: `await verifyPresentedClientCredential()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した -->
<!-- 届く先: hono:revocation -->
共有の `verifyPresentedClientCredential()` が依存を受け取るようになったので、`dependenciesOf(c)` で渡す。
このエンドポイントのステップを依存の上に移すまでの、移行の形である。

<!-- 関連するテスト（16）: should return the client_id of a client authenticated with client_secret_basic / should return the client_id of a client authenticated with client_secret_post / should reject a wrong client_secret with invalid_client / should reject a confidential client that presents only its client_id with invalid_client / should return the client_id of a client authenticated with a client assertion for the revocation endpoint / should reject a client assertion for the token endpoint with invalid_client / should return the client_id of a public client that presents only its client_id / should reject a public client that presents a client_secret with invalid_client / should revoke a refresh token with the access tokens of its grant and answer 200 with an empty body / should answer 200 for a token the provider never issued ほか 6。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: クライアントの認証の結果は変わらないので、既存のテストは移す前と同じ結果を返すことの確かめに使う。

## processEndSessionRequest <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest -->

<!-- 自動要約: `idTokenHintJwks()` の呼び出し: 引数の `c` を `dependenciesOf(c)` に変えた / `dependenciesOf()` の呼び出し を足した / 条件 `jwks === undefined` を消した -->
<!-- 届く先: hono:logout -->
`idTokenHintJwks()` に依存を渡す。
このステップはまだ `c` を受け取るので、`dependenciesOf(c)` で渡す。
`idTokenHintJwks()` が鍵の集合を必ず返すようになったので、鍵が無いときに投げる分岐は消した。

<!-- 関連するテスト（18）: should delete the session and clear its cookie for a valid hint of the session user / should redirect to the registered post_logout_redirect_uri with state appended / should show the completed screen instead of redirecting to an unregistered URI / should ask for confirmation and keep the session without an id_token_hint / should ask for confirmation for a valid hint of another user and keep the hint's redirect / should ask for confirmation without a redirect for a hint signed by another issuer / should ask for confirmation without a redirect when client_id is not the audience of the hint / should rethrow a failure of the JWKS provider / should answer 405 with the methods of a subpath a feature registered / should answer GET without a hint with the confirmation screen and its cookie, keeping the session ほか 8。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: 鍵の集合を読めないときにエラーを投げ直すテストを含め、ログアウトの応答は変わらないので、既存のテストは移す前と同じ応答を返すことの確かめに使う。

## idTokenHintJwks <!-- hono:oidc-provider/id-token-hint-jwks.ts#idTokenHintJwks -->

<!-- 自動要約: 宣言を `idTokenHintJwks(c)` から `idTokenHintJwks(deps)` に変えた / 条件 `deps.jwksProvider !== undefined`: `provider` を `deps.jwksProvider` に変えた / `return deps.jwksProvider()`: `provider()` を `deps.jwksProvider()` に置き換えた / `provider()` の呼び出し を `deps.jwksProvider()` の呼び出し に置き換えた / `return signingKeysToJwkSet(deps.idTokenSigningKey…`: 引数の `keys` を `deps.idTokenSigningKeys` に変えた / `signingKeysToJwkSet()` の呼び出し: 引数の `keys` を `deps.idTokenSigningKeys` に変えた -->
<!-- 届く先: hono:authorize, hono:token, hono:logout -->
`jwksProvider` と ID トークンの署名鍵を依存から読む。
依存の組み立て（`loadSigningKeys()`）が ID トークンの署名鍵を必ず入れるので、どちらも無いときに `undefined` を返す場合は無くなり、戻り値の型から `undefined` を外した。

<!-- 関連するテスト（184）: should answer 405 with Allow: POST for GET /token / should answer 405 with the methods of a subpath a feature registered / should answer the preflight of /token with the protected policy / should serve the token endpoint of the provider / should bring the method enforcement of the provider onto its paths / should redirect to the login screen of the issuer with the transaction cookie / should build the screen URL on the issuer rather than on the host of the request / should accept the authorization request as a form POST / should redirect to the consent screen with the transaction cookie when the signed-in End-User has not consented / should redirect the browser back to the client with the authorization code ほか 174。どれかを変えるか、変えない理由を次の行に書く -->
テストを変えない理由: `id_token_hint` を検証するエンドポイントのテストは、移す前と同じ鍵で検証することの確かめに使う。
