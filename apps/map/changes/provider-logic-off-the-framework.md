# Provider のロジックをフレームワークから引きはがせる形にする

OP のステップと、その下の関数が、フレームワークのコンテキスト（Hono の `c`）と Web 標準の `Request` / `Response` を受け取らない形にした。
フレームワークに触れてよいのは縁（ルーティング、ハンドラー、マッパー、レスポンスの組み立て、画面の描画、依存の組み立て）だけである。
設計は `apps/map/docs/design-provider-logic-off-the-framework.md` にある。
形を変えたのは、Hono のツリー（Express と Fastify の出力の元でもある）と Next.js のツリーの両方である。
層の境界、共有のファイルが二つのツリーで同じ内容であること、エンドポイントのステップの並びが同じであることは、`.github/scripts/lint-provider-layers.mjs` が検査する。
違反を見逃す許可リスト（`.github/scripts/provider-layers-allowlist.json`）は空である。
前半の節は Hono のツリーと core の関数、「ここからは Next.js のツリー」より後の節は Next.js のツリーの関数についてである。

- 依存は `ProviderDependencies` という一つの型のあるオブジェクトで、ステップは使う項目だけを `Pick` で受け取る。
- リクエストから読む値は、縁のマッパー（`request.ts`）が取り出して渡す。
- ステップはレスポンスを送らず、レスポンスの記述（`EndpointResponse`）を返す。
- セッションのリゾルバは、`Request` ではなく `SessionRequestInput` を受け取る。

## 受け入れた振る舞いの変更

- 登録エンドポイントを除く API エンドポイントは、`Content-Type` を確かめる前にボディを読む。
- ボディは `Request` から一度だけ読む。
- 登録エンドポイントに、ボディを読む前にヘッダーを確かめるステップ `[check-request-headers]` が増えた。
- アプリが渡す `sessionResolver` は `SessionRequestInput` を受け取る。
- 機能の `context` フックは、リクエストコンテキストではなく、組み立て中の依存を受け取る。

## resolvePromptNoneSession <!-- core:auth-transaction.ts#resolvePromptNoneSession -->

`SessionResolver` を `SessionResolver<TInput = Request>` にしたので、この関数も渡された値をそのままリゾルバへ渡す。
型引数を省いた呼び出しは、これまでどおり `Request` を渡す。
Hono の OP は `SessionRequestInput`（`Cookie` ヘッダーの値と、アプリが足した値）を渡すので、セッションのリゾルバは `Request` を受け取らない。

## parseAuthorizationRequest <!-- hono:oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequest -->

リクエストそのものではなく、マッパーが取り出した値（メソッド、`Content-Type`、クエリ、ボディの文字列）を受け取る同期の関数にした。
ボディを読むのはマッパーで、この関数は読まない。
POST で `Content-Type` がフォームなのにボディが `null`（マッパーが読めなかった）のときは例外を投げ、認可エンドポイントはそれを `server_error` で返す。

## reuseExistingSession <!-- hono:oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

セッションのリゾルバに、リクエストではなく `SessionRequestInput` を渡す。
リゾルバは依存に必ず入っているので、「リゾルバが無い」ときの分岐は消した。

## completePromptNoneRequest <!-- hono:oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest -->

セッションのリゾルバに、リクエストではなく `SessionRequestInput` を渡す。
セッションと同意のリゾルバは依存に必ず入っているので、「設定されていない」ときに `login_required` / `consent_required` を返す分岐は届かなくなっており、消した。

## sessionRequestInputOf <!-- hono:oidc-provider/endpoints/authorize/request.ts#sessionRequestInputOf -->

セッションのリゾルバが読む値を、縁でリクエストから取り出す。
`Cookie` ヘッダーの値は OP が入れ、ほかの値はアプリが `customSessionRequestInputOf` で足す。
`cookie` は後から重ねるので、アプリの関数が `cookie` を返しても上書きできない。

## createStoreResolvers <!-- hono:oidc-provider/resolvers.ts#createStoreResolvers -->

既定のセッションのリゾルバが、`Request` ではなく `SessionRequestInput` の `cookie` からセッション ID を読む。
アプリが自分で渡す `sessionResolver` も同じ値を受け取る（生成されたコードの互換性が変わる点）。

## createStoreResolvers <!-- nextjs:app/_oidc-provider/resolvers.ts#createStoreResolvers -->

Next.js の既定のセッションのリゾルバも、`Request` ではなく `SessionRequestInput` の `cookie` からセッション ID を読む。
`sessionResolver` が受け取る値を、どのフレームワークの生成コードでも同じにするためである。
`resolvers.ts` と `session.ts` は、Hono のツリーと同じ内容のファイルになった。

## idTokenHintJwks <!-- hono:oidc-provider/id-token-hint-jwks.ts#idTokenHintJwks -->

ID トークンの署名鍵は依存の組み立てで必ず読み込まれるので、検証鍵が無いことはない。
戻り値から `undefined` を外し、呼び出し側（認可、ログアウト、ID-JAG）の「鍵が無い」分岐を消した。

## verifyIdTokenHint <!-- hono:oidc-provider/endpoints/authorize/steps/verify-id-token-hint.ts#verifyIdTokenHint -->

依存を引数で受け取る。
`idTokenHintJwks()` が必ず鍵の集合を返すようになったので、`jwksProvider is not configured` で `login_required` を返す分岐（届かない分岐）を消した。

## selectJarmSigningKey <!-- hono:oidc-provider/features/jarm/response-mode.ts#selectJarmSigningKey -->

依存の `signingKeys` は必ず配列なので、型のキャストと「無ければ空の配列」を消した。
鍵が一つも無いときに `selectSigningKeyByAlg()` が投げるのは変わらない。

## setRequestContext <!-- hono:oidc-provider/app.ts#setRequestContext -->

リクエストコンテキストに入れるのを、依存（`provider`）、縁の値（`providerEdge`）、ビュー（`views`）の三つだけにした。
依存の項目を一つずつ `c.set('<キー>', …)` で入れるのをやめたので、ステップは `c.get('<キー>')` では何も読めない。
署名鍵を読めないときに、何も入れずに 503 を返すのは変わらない。

## createProviderDependencies <!-- hono:oidc-provider/app.ts#createProviderDependencies -->

OP の依存を、リクエストコンテキストを読まずに一つのオブジェクトに組み立てる。
実行環境の値（署名鍵、ストア、`db/` のクライアント）は引数で受け取るので、テストも同じ関数で同じ依存を作れる。

テストを変えない理由: この関数を名指すテストは無い。ステップのテストは `providerDependencies()`（`test-support/context.ts`）を通して、アプリへリクエストを送るテストは `setRequestContext()` を通して、この関数が組み立てた依存で動く。組み立てた依存の中身は、依存を受け取る形に直したそれらのテストが確かめている。

## loadSigningKeys <!-- hono:oidc-provider/app.ts#loadSigningKeys -->

署名鍵の読み込みと検証を `setRequestContext()` から切り出した。
失敗を依存の組み立ての前で止めるためで、テストの依存（`providerDependencies()`）も同じ関数を通る。

## createApp <!-- hono:oidc-provider/app.ts#createApp -->

オプションの型を `OidcProviderAppOptions` にした。
アプリが `SessionRequestInput` に値を足したときだけ、`customSessionRequestInputOf` が必須になる。

## hono:createProviderEdge, hono:emptySessionRequestInput

リクエストを読む関数を持つ値（`ProviderEdge`）を、依存とは別に作る。
ステップに `Request` を渡さないためで、縁の値を受け取るのは認可エンドポイントのブロック関数だけである。
`customSessionRequestInputOf` が渡されていなければ、空のオブジェクトを返す関数を使う。

## hono:dependenciesOf, hono:edgeOf, hono:sendResponse

パイプラインがフレームワークのコンテキストに触れる場所を、この三つに集めた。
`dependenciesOf()` と `edgeOf()` は `setRequestContext()` が入れた値を取り出し、`sendResponse()` はステップが返したレスポンスの記述（`EndpointResponse`）をフレームワークのレスポンスにする。
`sendResponse()` は `c.header()` と `c.json()` / `c.body()` で作るので、CORS のミドルウェアが付けたヘッダーも残る。

## register <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts#register -->

ハンドラーは依存とリクエストを取り出してこの関数を呼び、返ったレスポンスの記述を送るだけにした。
ボディを読む前にヘッダーだけを確かめる `[check-request-headers]` のブロックを `[parse-request]` の前に足した。
認可されていないリクエストや大きすぎるリクエストのボディを読まないためである。

テストを変えない理由: この関数を名指すテストは無いが、`registerApp` へリクエストする pipeline.test.ts に、ヘッダーで拒否したリクエストのボディを読まないことの検証を足した。

## checkRegistrationRequestHeaders <!-- hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/check-request-headers.ts#checkRegistrationRequestHeaders -->

`Authorization`、`Content-Type`、`Content-Length` の確認を、ボディを読む前の独立したステップにした。
ほかの API エンドポイントはボディを読んでから `Content-Type` を確かめるが、登録エンドポイントは認証の無い相手から大きなボディを受け取りうるので、先に確かめる。

## shared <!-- hono:oidc-provider/shared.ts#shared -->

プロセスで一つでなければならない値を、`globalThis` に名前を付けて置く関数を足した。
Next.js は Route Handler、ページ、`instrumentation.ts` の層ごとにモジュールを読み込むので、モジュールの最上位で作った値は層ごとに別のものになる。
機能の設定のオブジェクト（`features/<id>/config.ts`）はアプリが起動時に書き換えるので、共有のファイルのまま、どの層からも同じ値に届く必要がある。
Hono では読み込みは一度だが、共有のファイルを二つのツリーで同じ内容にするために、同じ関数を使う。

## dpopNonceKeyOf <!-- hono:oidc-provider/features/dpop/nonce.ts#dpopNonceKeyOf -->

秘密を渡されなかったときにインスタンスごとに作る鍵を、モジュールの変数ではなく `shared()` で `globalThis` に置く。
Next.js では、トークンエンドポイントの Route Handler と、ノンスを確かめるほかの Route Handler が、同じ鍵を使う必要がある。
鍵の作り方と、秘密を渡されたときの動きは変えていない。

## hono:applyContextOf

機能の `context` フックに、リクエストコンテキストではなく、そこまでに組み立てた依存（`input.deps`）と実行環境の値を渡す。
フックが返した値は依存に重なる。
生成されたコードで自作の機能を持つ人は、フックの引数を読み替える必要がある。

## hono:describeLoginScreen, hono:loginPageParams, hono:renderLoginMethods, hono:loginMethodViewsOf, hono:buildGoogleSignIn

ログインの方法を、共有の側の「何を表示するか」（`LoginMethod.describe()`。依存を読んで表示用の値を返す）と、縁の側の「どう描くか」（`LoginMethodView.render()`）に分けた。
ステップは JSX もフレームワークのコンテキストも扱わず、ログイン画面のページが、返ってきた表示用の値を `id` の合うビューで描く。

## hono:isSameOriginFormPost, hono:urlTransactionIdOf

画面のステップが `Request` を受け取らないように、照合に使う値だけを受け取る形にした。
`urlTransactionIdOf()` は URL の `transaction_id` の値の一覧から、`isSameOriginFormPost()` は `Origin` と `Sec-Fetch-Site` の値から判断する。
判断の中身は変えていない。

テストを変えない理由: `isSameOriginFormPost()` の判断は変えておらず、cookies.test.ts の既存の検証は、引数をヘッダーの値に替えただけで同じ期待のまま通る。

## hono:parEndpointRejectionOf, hono:verifyDpopRequestProof, hono:provideDpopNonce, hono:requireDpopNonce, hono:bindPushedDpopKey, hono:readDpopUserInfoRequest, hono:requireTokenDpopNonce, hono:requirePushedDpopNonce, hono:verifyDpopTokenRequest

`DPoP-Nonce` ヘッダーを、コンテキストに直接書かずに、ハンドラーが持つ `responseHeaders` に書く。
ノンスを確かめた時刻（`dpopNonceCheckedAt`）も、コンテキストに置かずに戻り値で返す。
証明の検証は、リクエストではなく、マッパーが取り出した `DPoP` ヘッダーの値とメソッドを受け取る。

## formBodyHasAccessToken <!-- hono:oidc-provider/features/dpop/steps/read-dpop-access-token.ts#formBodyHasAccessToken -->

ボディをもう一度読まずに、マッパーが一度だけ読んだボディの文字列を受け取る。

テストを変えない理由: ファイルの中だけの関数で、`readDpopUserInfoRequest()` のテストが、フォームのボディにアクセストークンがある場合を同じ期待で確かめている。

## hono:rawAuthorizationRequestOf, hono:tokenRequestOf, hono:userInfoRequestOf, hono:backchannelAuthenticationRequestOf, hono:cibaDecisionSubmissionOf, hono:cibaDeviceRequestOf, hono:cibaLoginSubmissionOf, hono:formFieldOf, hono:deviceAuthorizationRequestOf, hono:deviceDecisionSubmissionOf, hono:deviceLoginSubmissionOf, hono:deviceUserCodeSubmissionOf, hono:dpopProofOf, hono:registrationRequestBodyOf, hono:registrationRequestHeadersOf, hono:introspectionRequestOf, hono:introspectionAcceptOf, hono:pushedAuthorizationRequestOf, hono:revocationRequestOf, hono:endSessionFormRequestOf, hono:endSessionQueryRequestOf, hono:logoutApprovalOf, hono:consentRequestOf, hono:consentSubmissionOf, hono:loginRequestOf, hono:loginSubmissionOf, hono:googleLoginCallbackOf <!-- hono:oidc-provider/endpoints/authorize/request.ts#rawAuthorizationRequestOf hono:oidc-provider/endpoints/token/request.ts#tokenRequestOf hono:oidc-provider/endpoints/userinfo/request.ts#userInfoRequestOf hono:oidc-provider/features/ciba/request.ts#backchannelAuthenticationRequestOf hono:oidc-provider/features/ciba/request.ts#cibaDecisionSubmissionOf hono:oidc-provider/features/ciba/request.ts#cibaDeviceRequestOf hono:oidc-provider/features/ciba/request.ts#cibaLoginSubmissionOf hono:oidc-provider/endpoints/consent/request.ts#formFieldOf hono:oidc-provider/endpoints/login/request.ts#formFieldOf hono:oidc-provider/features/ciba/request.ts#formFieldOf hono:oidc-provider/features/device-authorization-grant/request.ts#formFieldOf hono:oidc-provider/features/rp-initiated-logout/request.ts#formFieldOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceAuthorizationRequestOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceDecisionSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceLoginSubmissionOf hono:oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeSubmissionOf hono:oidc-provider/features/dpop/request.ts#dpopProofOf hono:oidc-provider/features/dynamic-client-registration/request.ts#registrationRequestBodyOf hono:oidc-provider/features/dynamic-client-registration/request.ts#registrationRequestHeadersOf hono:oidc-provider/features/introspection/request.ts#introspectionRequestOf hono:oidc-provider/features/jwt-introspection-response/request.ts#introspectionAcceptOf hono:oidc-provider/features/par/request.ts#pushedAuthorizationRequestOf hono:oidc-provider/features/revocation/request.ts#revocationRequestOf hono:oidc-provider/features/rp-initiated-logout/request.ts#endSessionFormRequestOf hono:oidc-provider/features/rp-initiated-logout/request.ts#endSessionQueryRequestOf hono:oidc-provider/features/rp-initiated-logout/request.ts#logoutApprovalOf hono:oidc-provider/endpoints/consent/request.ts#consentRequestOf hono:oidc-provider/endpoints/consent/request.ts#consentSubmissionOf hono:oidc-provider/endpoints/login/request.ts#loginRequestOf hono:oidc-provider/endpoints/login/request.ts#loginSubmissionOf hono:oidc-provider/features/google-login/request.ts#googleLoginCallbackOf -->

エンドポイントがリクエストから読む値を取り出す、縁の関数（マッパー）である。
値を取り出すだけで、検証せず、依存を読まず、例外を投げない。
検証はステップがする。
ボディはここで一度だけ読み、読めなかったときは `null`（フォームのフィールドは空）にする。
ステップと、その下の関数は `Request` を受け取らない。

テストを変えない理由: `formFieldOf()` はファイルの中だけの関数で、同じファイルのマッパーのテスト（request.test.ts）が、フィールドが無いとき、繰り返されたとき、フォームとして読めないときを確かめている。

## hono:discovery, hono:serveJwks, hono:token, hono:userinfo, hono:requestBackchannelAuthentication, hono:authorizeDevice, hono:introspect, hono:pushAuthorizationRequest, hono:revoke <!-- endpoint:discovery hono:oidc-provider/endpoints/discovery/pipeline.ts#discovery hono:oidc-provider/endpoints/jwks/pipeline.ts#serveJwks endpoint:token hono:oidc-provider/endpoints/token/pipeline.ts#token hono:oidc-provider/endpoints/userinfo/pipeline.ts#userinfo hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline.ts#requestBackchannelAuthentication hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline.ts#authorizeDevice hono:oidc-provider/features/introspection/endpoints/introspection/pipeline.ts#introspect hono:oidc-provider/features/par/endpoints/par/pipeline.ts#pushAuthorizationRequest hono:oidc-provider/features/revocation/endpoints/revocation/pipeline.ts#revoke -->

ハンドラーの中身を、依存とリクエスト（と、ヘッダーを足すエンドポイントでは `responseHeaders`）を受け取り、レスポンスの記述を返すブロック関数に出した。
ハンドラーは `dependenciesOf(c)` と `c.req.raw` を渡してこの関数を呼び、返った記述を `sendResponse()` で送るだけである。
マーカーの行とステップの順は変えていない。
ボディは、マッパーが `Content-Type` を確かめる前に一度だけ読む。

テストを変えない理由: 応答の中身は変えていない。この関数を名指すテストは無いが、各エンドポイントの pipeline.test.ts がアプリへリクエストして、同じ期待のまま通る。

## ciba <!-- endpoint:ciba -->

画面のページ（縁）は、依存を `dependenciesOf(c)` で、リクエストの値をマッパーで取り出してステップへ渡し、返った結果を描くだけにした。
フォームの本文をページが `c.req.parseBody()` で読むのをやめ、マッパーが `Request` から一度だけ読む。
認可エンドポイントのページだけは、セッションのリゾルバへ渡す値を作るために縁の値（`edgeOf(c)`）も渡す。

テストを変えない理由: 画面の応答は変えていない。認証デバイスの画面へリクエストするテスト（page のテストとブラウザの流れのテスト）が、同じ期待のまま通る。

## device <!-- endpoint:device -->

画面のページ（縁）は、依存を `dependenciesOf(c)` で、リクエストの値をマッパーで取り出してステップへ渡し、返った結果を描くだけにした。
フォームの本文をページが `c.req.parseBody()` で読むのをやめ、マッパーが `Request` から一度だけ読む。
認可エンドポイントのページだけは、セッションのリゾルバへ渡す値を作るために縁の値（`edgeOf(c)`）も渡す。

テストを変えない理由: 画面の応答は変えていない。デバイスの確認画面へリクエストするテスト（page のテストとブラウザの流れのテスト）が、同じ期待のまま通る。

## logout <!-- endpoint:logout -->

画面のページ（縁）は、依存を `dependenciesOf(c)` で、リクエストの値をマッパーで取り出してステップへ渡し、返った結果を描くだけにした。
フォームの本文をページが `c.req.parseBody()` で読むのをやめ、マッパーが `Request` から一度だけ読む。
認可エンドポイントのページだけは、セッションのリゾルバへ渡す値を作るために縁の値（`edgeOf(c)`）も渡す。

テストを変えない理由: 画面の応答は変えていない。ログアウトのエンドポイントへリクエストするテストが、同じ期待のまま通る。

## hono:handleAuthorizationRequest, hono:screenUrl, hono:consentScreenUrl

画面のページ（縁）は、依存を `dependenciesOf(c)` で、リクエストの値をマッパーで取り出してステップへ渡し、返った結果を描くだけにした。
フォームの本文をページが `c.req.parseBody()` で読むのをやめ、マッパーが `Request` から一度だけ読む。
認可エンドポイントのページだけは、セッションのリゾルバへ渡す値を作るために縁の値（`edgeOf(c)`）も渡す。

## hono:processAuthorizationRequest, hono:prepareConsent, hono:submitConsent, hono:prepareLogin, hono:submitLogin, hono:completeGoogleLogin

画面のパイプラインを、依存とリクエストの値を受け取る関数にした。
フレームワークのコンテキストも `Request` も受け取らないので、Next.js のページと Route Handler も、同じステップを同じ順に呼ぶ `pipeline.ts` を持てる。
`processAuthorizationRequest()` だけは `Request` と縁の値を受け取り、最初のブロックでマッパーに渡す。
マーカーの行とステップの順は変えていない。

## hono:authorizationErrorOutcome, hono:respondDiscovery, hono:respondJwks, hono:buildTokenResponse, hono:respondTokenError, hono:respondToken, hono:buildUserInfoResponse, hono:respondUserInfoError, hono:respondUserInfo, hono:noStore, hono:respondBackchannelAuthenticationError, hono:respondBackchannelAuthentication, hono:respondDeviceAuthorizationError, hono:respondDeviceAuthorization, hono:registrationResponseOf, hono:respondRegistrationError, hono:respondRegistration, hono:respondIntrospectionError, hono:respondIntrospection, hono:signIntrospectionResponse, hono:respondParError, hono:respondPar, hono:respondRevocationError, hono:respondRevocation <!-- hono:oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome hono:oidc-provider/endpoints/discovery/steps/respond.ts#respondDiscovery hono:oidc-provider/endpoints/jwks/steps/respond.ts#respondJwks hono:oidc-provider/endpoints/token/steps/build-token-response.ts#buildTokenResponse hono:oidc-provider/endpoints/token/steps/respond-error.ts#respondTokenError hono:oidc-provider/endpoints/token/steps/respond.ts#respondToken hono:oidc-provider/endpoints/userinfo/steps/build-response.ts#buildUserInfoResponse hono:oidc-provider/endpoints/userinfo/steps/respond-error.ts#respondUserInfoError hono:oidc-provider/endpoints/userinfo/steps/respond.ts#respondUserInfo hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/response.ts#noStore hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/response.ts#noStore hono:oidc-provider/features/revocation/endpoints/revocation/response.ts#noStore hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond-error.ts#respondBackchannelAuthenticationError hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond.ts#respondBackchannelAuthentication hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond-error.ts#respondDeviceAuthorizationError hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond.ts#respondDeviceAuthorization hono:oidc-provider/features/dynamic-client-registration/endpoints/register/response.ts#registrationResponseOf hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond-error.ts#respondRegistrationError hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond.ts#respondRegistration hono:oidc-provider/features/introspection/endpoints/introspection/steps/respond-error.ts#respondIntrospectionError hono:oidc-provider/features/introspection/endpoints/introspection/steps/respond.ts#respondIntrospection hono:oidc-provider/features/jwt-introspection-response/steps/sign-response.ts#signIntrospectionResponse hono:oidc-provider/features/par/endpoints/par/steps/respond-error.ts#respondParError hono:oidc-provider/features/par/endpoints/par/steps/respond.ts#respondPar hono:oidc-provider/features/revocation/endpoints/revocation/steps/respond-error.ts#respondRevocationError hono:oidc-provider/features/revocation/endpoints/revocation/steps/respond.ts#respondRevocation -->

レスポンスを自分で送らずに、レスポンスの記述（`EndpointResponse`。ステータス、ヘッダー、本文）を返す。
送るのは縁の `sendResponse()` である。
Next.js では、`toResponse()` が同じ記述から `Response` を作る。
ステータス、ヘッダー、本文の中身は変えていない。

テストを変えない理由: `noStore()` はファイルの中だけの関数で、応答のヘッダーは変えていない。各エンドポイントの respond のテストと pipeline.test.ts が `Cache-Control: no-store` を同じ期待で確かめている。

## hono:issueHybridConsentResponse, hono:issueHybridIdToken, hono:issueHybridTokens, hono:issueImplicitConsentResponse, hono:issueImplicitAccessToken, hono:issueImplicitTokens, hono:resolveImplicitAcrAmr, hono:selectImplicitSigningKeys

コンテキストの代わりに依存を引数で受け取る。
発行するトークンと認可レスポンスは変えていない。

テストを変えない理由: 引数を依存に替えただけで、発行の中身は変えていない。`issueImplicitTokens()` と `issueHybridTokens()` のテスト（tokens.test.ts）と各ステップのテストが、依存を渡す形に替えて同じ期待のまま通る。

## validateDeviceAuthorizationRequest <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request.ts#validateDeviceAuthorizationRequest -->

コンテキストの代わりに、依存（`config`）を引数で受け取る。
検証の中身は変えていない。

テストを変えない理由: 検証の中身は変えていない。validate-request.test.ts の検証は、コンテキストの代わりに依存を渡すように替えただけで、同じ期待のまま通る。

## hono:verifyPresentedClientCredential, hono:verifyPrivateKeyJwtAssertion, hono:getClientKeyResolver, hono:withRegisteredClientJwksUri, hono:restoreResponseMode, hono:createAuthorizationTransaction, hono:issueAuthorizationCodeResponse, hono:parseAuthorizationRequestParams, hono:resolveAuthorizationClient, hono:rejectCombinedPromptNone, hono:validateAuthorizationRequestParams, hono:buildConsentRedirect, hono:denyAuthorizationRequest, hono:describeConsentScreen, hono:issueConsentedAuthorizationCode, hono:loadTransaction, hono:recordConsentDecision, hono:rejectCrossOriginFormPost, hono:requireAuthenticatedSubject, hono:buildDiscoveryMetadata, hono:collectAdvertisedSigningKeys, hono:collectPublishedKeys, hono:authenticateEndUser, hono:discardSessionForFreshLogin, hono:establishBrowserSession, hono:handOffToConsent, hono:loadTransactionById, hono:recordLoginFailure, hono:authenticateTokenClient, hono:issueAccessToken, hono:issueIdToken, hono:parseTokenRequest, hono:persistAccessToken, hono:resolveTokenAcrAmr, hono:resolveTokenSubject, hono:selectTokenSigningKeys, hono:validateAuthorizationCodeGrant, hono:parseUserInfoRequest, hono:resolveUserInfoToken, hono:resolveUserInfoResponseClaims, hono:authenticateCibaClient, hono:createBackchannelAuthenticationRequest, hono:parseBackchannelAuthenticationRequest, hono:listPendingRequests, hono:prepareCibaDevice, hono:submitCibaDecision, hono:submitCibaLogin, hono:redeemCibaRequest, hono:issueClientCredentialsToken, hono:authenticateDeviceClient, hono:issueDeviceCodes, hono:parseDeviceAuthorizationRequest, hono:submitDeviceDecision, hono:submitDeviceLogin, hono:submitDeviceUserCode, hono:redeemDeviceCode, hono:registerDpopClientMetadata, hono:boundGrantRecordOf, hono:validateDpopGrantBinding, hono:parseRegistrationRequest, hono:storeRegisteredClient, hono:validateRegistrationMetadata, hono:verifyRegistrationAccess, hono:resolveRegistrationMetadata, hono:verifyGoogleLoginCallback, hono:issueIdJag, hono:redeemIdJag, hono:authenticateIntrospectionClient, hono:parseIntrospectionRequest, hono:resolveIntrospectedToken, hono:resolveJarmResponseContext, hono:authenticatePushingClient, hono:parsePushedAuthorizationRequest, hono:storePushedRequest, hono:validatePushedRequest, hono:resolvePushedAuthorizationRequest, hono:decideRefreshTokenIssuance, hono:issueRefreshToken, hono:revokeRotatedRefreshToken, hono:validateRefreshTokenGrant, hono:fetchRequestUri, hono:resolveRequestObject, hono:authenticateRevocationClient, hono:parseRevocationRequest, hono:resolveRevocationTokenTarget, hono:revokeToken, hono:approveLogout, hono:processEndSessionRequest, hono:exchangeToken <!-- hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential hono:oidc-provider/client-auth.ts#verifyPrivateKeyJwtAssertion hono:oidc-provider/client-jwks-uri.ts#getClientKeyResolver hono:oidc-provider/client-jwks-uri.ts#withRegisteredClientJwksUri hono:oidc-provider/endpoints/authorize/response-mode.ts#restoreResponseMode hono:oidc-provider/endpoints/authorize/steps/create-transaction.ts#createAuthorizationTransaction hono:oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse hono:oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequestParams hono:oidc-provider/endpoints/authorize/steps/resolve-client.ts#resolveAuthorizationClient hono:oidc-provider/endpoints/authorize/steps/validate-prompt-combination.ts#rejectCombinedPromptNone hono:oidc-provider/endpoints/authorize/steps/validate-request.ts#validateAuthorizationRequestParams hono:oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect hono:oidc-provider/endpoints/consent/steps/deny-authorization.ts#denyAuthorizationRequest hono:oidc-provider/endpoints/consent/steps/describe-consent-screen.ts#describeConsentScreen hono:oidc-provider/endpoints/consent/steps/issue-authorization-code.ts#issueConsentedAuthorizationCode hono:oidc-provider/endpoints/consent/steps/load-transaction.ts#loadTransaction hono:oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransaction hono:oidc-provider/endpoints/consent/steps/record-consent.ts#recordConsentDecision hono:oidc-provider/endpoints/consent/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost hono:oidc-provider/endpoints/login/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost hono:oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject hono:oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata hono:oidc-provider/endpoints/discovery/steps/collect-signing-algorithms.ts#collectAdvertisedSigningKeys hono:oidc-provider/endpoints/jwks/steps/collect-public-keys.ts#collectPublishedKeys hono:oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser hono:oidc-provider/endpoints/login/steps/discard-session-for-fresh-login.ts#discardSessionForFreshLogin hono:oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession hono:oidc-provider/endpoints/login/steps/hand-off-to-consent.ts#handOffToConsent hono:oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransactionById hono:oidc-provider/endpoints/login/steps/record-login-failure.ts#recordLoginFailure hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient hono:oidc-provider/endpoints/token/steps/issue-access-token.ts#issueAccessToken hono:oidc-provider/endpoints/token/steps/issue-id-token.ts#issueIdToken hono:oidc-provider/endpoints/token/steps/parse-request.ts#parseTokenRequest hono:oidc-provider/endpoints/token/steps/persist-access-token.ts#persistAccessToken hono:oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr hono:oidc-provider/endpoints/token/steps/resolve-subject.ts#resolveTokenSubject hono:oidc-provider/endpoints/token/steps/select-signing-keys.ts#selectTokenSigningKeys hono:oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts#validateAuthorizationCodeGrant hono:oidc-provider/endpoints/userinfo/steps/parse-access-token.ts#parseUserInfoRequest hono:oidc-provider/endpoints/userinfo/steps/resolve-access-token.ts#resolveUserInfoToken hono:oidc-provider/endpoints/userinfo/steps/resolve-claims.ts#resolveUserInfoResponseClaims hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/create-request.ts#createBackchannelAuthenticationRequest hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request.ts#parseBackchannelAuthenticationRequest hono:oidc-provider/features/ciba/endpoints/ciba/outcome.ts#listPendingRequests hono:oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-decision.ts#submitCibaDecision hono:oidc-provider/features/ciba/endpoints/ciba/steps/submit-login.ts#submitCibaLogin hono:oidc-provider/features/ciba/steps/dispatch-ciba.ts#redeemCibaRequest hono:oidc-provider/features/client-credentials/steps/dispatch-client-credentials.ts#issueClientCredentialsToken hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/issue-device-code.ts#issueDeviceCodes hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request.ts#parseDeviceAuthorizationRequest hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-decision.ts#submitDeviceDecision hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-login.ts#submitDeviceLogin hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode hono:oidc-provider/features/device-authorization-grant/steps/dispatch-device-code.ts#redeemDeviceCode hono:oidc-provider/features/dpop/steps/validate-dpop-client-metadata.ts#registerDpopClientMetadata hono:oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#boundGrantRecordOf hono:oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#validateDpopGrantBinding hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/parse-request.ts#parseRegistrationRequest hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts#storeRegisteredClient hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#validateRegistrationMetadata hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-initial-access-token.ts#verifyRegistrationAccess hono:oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-software-statement.ts#resolveRegistrationMetadata hono:oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts#verifyGoogleLoginCallback hono:oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#issueIdJag hono:oidc-provider/features/id-jag/steps/dispatch-id-jag-redemption.ts#redeemIdJag hono:oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient hono:oidc-provider/features/introspection/endpoints/introspection/steps/parse-request.ts#parseIntrospectionRequest hono:oidc-provider/features/introspection/endpoints/introspection/steps/resolve-token.ts#resolveIntrospectedToken hono:oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts#resolveJarmResponseContext hono:oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient hono:oidc-provider/features/par/endpoints/par/steps/parse-request.ts#parsePushedAuthorizationRequest hono:oidc-provider/features/par/endpoints/par/steps/store-request.ts#storePushedRequest hono:oidc-provider/features/par/endpoints/par/steps/validate-request.ts#validatePushedRequest hono:oidc-provider/features/par/steps/resolve-pushed-request.ts#resolvePushedAuthorizationRequest hono:oidc-provider/features/refresh-token/steps/decide-refresh-token-issuance.ts#decideRefreshTokenIssuance hono:oidc-provider/features/refresh-token/steps/issue-refresh-token.ts#issueRefreshToken hono:oidc-provider/features/refresh-token/steps/revoke-rotated-refresh-token.ts#revokeRotatedRefreshToken hono:oidc-provider/features/refresh-token/steps/validate-refresh-token-grant.ts#validateRefreshTokenGrant hono:oidc-provider/features/request-object/steps/fetch-request-uri.ts#fetchRequestUri hono:oidc-provider/features/request-object/steps/resolve-request-object.ts#resolveRequestObject hono:oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient hono:oidc-provider/features/revocation/endpoints/revocation/steps/parse-request.ts#parseRevocationRequest hono:oidc-provider/features/revocation/endpoints/revocation/steps/resolve-token.ts#resolveRevocationTokenTarget hono:oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.ts#revokeToken hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/approve-logout.ts#approveLogout hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest hono:oidc-provider/features/token-exchange/steps/dispatch-token-exchange.ts#exchangeToken -->

フレームワークのコンテキスト（Hono の `c`）の代わりに、使う依存だけを `deps: Pick<ProviderDependencies, …>` で受け取る。
リクエストから読む値は、マッパーが取り出したものを引数で受け取る。
どの依存を使うかが型に出るので、テストは依存と値を直接渡せる。
Next.js のツリーも、同じ内容のファイルの同じ関数を呼ぶ。
処理の中身と、返す値・投げるエラーは変えていない。

## ここからは Next.js のツリー

Next.js のツリー（`apps/nextjs/src/app`）も、同じ形にした。
`_oidc-provider/` の下の共有のファイルは Hono のツリーと同じ内容で、Route Handler とページは、Hono の `pipeline.ts` と同じステップを同じ順に呼ぶ。
Next.js にしかないのは縁だけである。依存の組み立て（`provider.ts`、`app.ts`）、レスポンスの組み立て（`http.ts`、`pages/`）、Route Handler、ページ、画面（`screens.ts`）、環境変数を読む機能の定義（`features/<id>/feature.ts`）がそれに当たる。
以下の節は、見出しの HTML コメントの id で Next.js の関数だけを名指す。

- どのエンドポイントも、署名鍵を読み込めないときに止まる（Route Handler は 503、ページはエラー画面）。
- ログイン、同意、トランザクションのエラーで `/oidc-error` へ移すときの文言は、共有のステップが返すものになった。
- フォームの隠しフィールドの `transaction_id` が繰り返されたときは、最後の値を読む。
- `maronn-oidc generate nextjs --flow` は、ステップの並べ替えと取り外しを生成コードに反映する。

## createProviderDependencies, loadSigningKeys, validateSigningKeySet, dependencies, customSessionRequestInputOf <!-- nextjs:app/_oidc-provider/app.ts#createProviderDependencies nextjs:app/_oidc-provider/app.ts#loadSigningKeys nextjs:app/_oidc-provider/app.ts#validateSigningKeySet nextjs:app/_oidc-provider/provider.ts#dependencies nextjs:app/_oidc-provider/provider.ts#customSessionRequestInputOf -->

Next.js の依存の組み立てを、Hono の `app.ts` と同じ形にした。
`provider.ts` はオプション（`OidcProviderOptions`）と実行環境の値（署名鍵、ストア、クライアント）を持ち、`app.ts` の `createProviderDependencies()` が、それを型のある一つのオブジェクト（`ProviderDependencies`）にする。
Route Handler とページは、`dependencies()` でリクエストごとの依存を受け取ってステップへ渡す。
`loadSigningKeys()` と `validateSigningKeySet()` は、`provider.ts` から `app.ts` へ移した。
署名鍵を読み込めないとき、`dependencies()` は `undefined` を返し、Route Handler は `signingKeysUnavailable()` の 503 で、ページはエラー画面で応答する。
これまでは署名鍵を使うエンドポイントだけが止まっていたが、どのエンドポイントも止まる（Hono の `setRequestContext()` と同じ）。
`customSessionRequestInputOf()` は、セッションのリゾルバへ渡す値にアプリが値を足す場所で、既定は何も足さない。

テストを変えない理由: `validateSigningKeySet()` は置き場所を変えただけで、検証の中身は変えていない。`dependencies()` を名指すテストは無いが、署名鍵を読めないときの 503 を、`http.test.ts` と `userinfo`、`register` の route.test.ts に足した検証が確かめる。

## redirectToErrorPage, toResponse, withCors <!-- nextjs:app/_oidc-provider/http.ts#redirectToErrorPage nextjs:app/_oidc-provider/http.ts#toResponse nextjs:app/_oidc-provider/http.ts#withCors -->

`toResponse()` は、ステップが返したレスポンスの記述（`EndpointResponse`）を `Response` にする、Next.js でただ一つの場所である（Hono の `sendResponse()` に当たる）。
ヘッダーは、ハンドラーが持つ `responseHeaders`（`DPoP-Nonce` など）、記述のヘッダーの順に付ける。
`withCors()` は、リクエストごとのヘッダーを `WeakMap` から読むのをやめ、CORS のヘッダーを付けるだけにした。
`WeakMap` は `Request` をキーにしていたので、ステップが `Request` を受け取らない形では使えない。
`redirectToErrorPage()` は、`provider.ts` を読まずに `issuer` を引数で受け取り、ステップの結果が持つ Cookie も付けられる。

## redirectWithCookies, respondToClient, transactionReferenceOf, withCookies <!-- nextjs:app/_oidc-provider/pages/respond.ts#redirectWithCookies nextjs:app/_oidc-provider/pages/authorization-response.ts#respondToClient nextjs:app/_oidc-provider/pages/page-request.ts#transactionReferenceOf nextjs:app/_oidc-provider/pages/respond.ts#withCookies -->

画面のステップは、何をするか（どの画面を出すか、どこへ移すか、どの Cookie を付けるか）を結果として返し、`Response` を作らない。
`pages/` の関数は、Route Handler とページがその結果を HTTP にするためのものである。
`respondToClient()` は `authorize/response-mode.ts` から移し、認可レスポンスの記述（リダイレクトか `form_post` のフォーム）を受け取る。
`transactionReferenceOf()` はページのマッパーで、`next/headers` の `Cookie` とクエリの `transaction_id` を、Route Handler のマッパーと同じ型で返す。

テストを変えない理由: `redirectWithCookies()` を名指すテストは無いが、`authorize`、`login/submit`、`consent/decision` の route.test.ts が、リダイレクト先と `Set-Cookie` を新しい形に合わせた検証で確かめる。

## applyContextOf, responseTypesOf, LoginMethods, createDatabase, tokenGrantsOf, GoogleSignInButton <!-- nextjs:app/_oidc-provider/features/feature.ts#applyContextOf nextjs:app/_oidc-provider/features/feature.ts#responseTypesOf nextjs:app/login/page.tsx#LoginMethods nextjs:app/_oidc-provider/db/memory/database.ts#createDatabase nextjs:app/_oidc-provider/features/feature.ts#tokenGrantsOf nextjs:app/_oidc-provider/features/google-login/views.tsx#GoogleSignInButton -->

機能の定義（`feature.ts`）を `_oidc-provider/features/` へ移し、機能のフックの型を Hono と同じにした。
`applyContextOf()` は、機能の `context` フックに、そこまでに組み立てた依存を渡す（Hono の同じ名前の関数と同じ）。
ログイン方法は、共有の側の「何を表示するか」（`LoginMethod.describe()`）と、縁の側の「どう描くか」（`LoginMethodView.render()`）に分けた。
`LoginMethods` と `GoogleSignInButton` は描く側で、ログイン画面のページが、ステップの返した表示用の値を `id` の合うビューへ渡す。
`createDatabase()` は、Hono の `db/` と同じ呼び方ができるように引数を受け取るが、使わない。

## processAuthorizationRequest, GET, POST, respond <!-- nextjs:app/authorize/route.ts#processAuthorizationRequest nextjs:app/authorize/route.ts#GET nextjs:app/authorize/route.ts#POST nextjs:app/authorize/route.ts#respond -->

認可エンドポイントの Route Handler を、Hono の `endpoints/authorize/pipeline.ts` と同じステップを同じ順に呼ぶ形にした。
`processAuthorizationRequest()` は依存、リクエスト、縁の値を受け取り、ブロックごとに共有のステップを一つ呼んで、結果（`AuthorizationOutcome`）を返す。
`GET` と `POST` は `dependencies()` で依存を組み立て、`respond()` が結果を HTTP にする。
`[authenticate-silently]` と `[reuse-session]` は、セッションのリゾルバに `Request` を渡さず、`sessionRequestInputOf(request, edge)` の値を渡す。
クライアントへ返せないエラーは、これまでどおり 303 で `/oidc-error` へ移す（`Accept: application/json` には 400 の JSON）。
署名鍵を読み込めないときは、ステップを呼ばずに 503 を返す。

## requestBackchannelAuthentication, authorizeDevice, register, introspect, pushAuthorizationRequest, revoke, serveJwks, discovery, token, userinfo, POST, GET <!-- nextjs:app/(ciba)/backchannel_authentication/route.ts#requestBackchannelAuthentication nextjs:app/(device-authorization-grant)/device_authorization/route.ts#authorizeDevice nextjs:app/(dynamic-client-registration)/register/route.ts#register nextjs:app/(introspection)/introspect/route.ts#introspect nextjs:app/(par)/par/route.ts#pushAuthorizationRequest nextjs:app/(revocation)/revoke/route.ts#revoke nextjs:app/.well-known/jwks.json/route.ts#serveJwks nextjs:app/.well-known/openid-configuration/route.ts#discovery nextjs:app/token/route.ts#token nextjs:app/userinfo/route.ts#userinfo nextjs:app/(ciba)/backchannel_authentication/route.ts#POST nextjs:app/(device-authorization-grant)/device_authorization/route.ts#POST nextjs:app/(dynamic-client-registration)/register/route.ts#POST nextjs:app/(introspection)/introspect/route.ts#POST nextjs:app/(par)/par/route.ts#POST nextjs:app/(revocation)/revoke/route.ts#POST nextjs:app/.well-known/jwks.json/route.ts#GET nextjs:app/.well-known/openid-configuration/route.ts#GET nextjs:app/token/route.ts#POST nextjs:app/userinfo/route.ts#GET nextjs:app/userinfo/route.ts#POST -->

API の Route Handler を、Hono の `pipeline.ts` と同じ形にした。
`GET` / `POST` は `dependencies()` で依存を組み立て、同じファイルのブロック関数（Hono と同じ名前、同じステップ、同じ順。`lint-provider-layers.mjs` の `step-order` が確かめる）を呼び、返ったレスポンスの記述を `toResponse()` で `Response` にして `withCors()` に通す。
ブロック関数は依存とリクエスト（と、ヘッダーを足すエンドポイントでは `responseHeaders`）を受け取り、`Response` を作らない。
署名鍵を読み込めないときは、ステップを呼ばずに `signingKeysUnavailable()` の 503 を返す。
このため登録エンドポイントは、`Content-Type` と長さを確かめる前に 503 を返す。
ボディは、マッパーが `Content-Type` を確かめる前に一度だけ読む（Hono と同じ）。

テストを変えない理由: 署名鍵を読み込めるときの応答は変えていない。`userinfo` と `register` の route.test.ts は新しい形に合わせて直し、署名鍵を読み込めないときの 503 の検証を足した。ほかの Route Handler に関連するテストは、同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。

## completeGoogleLogin, prepareConsent, submitConsent, prepareLogin, submitLogin, POST <!-- nextjs:app/(google-login)/login/google/route.ts#completeGoogleLogin nextjs:app/consent/pipeline.ts#prepareConsent nextjs:app/consent/pipeline.ts#submitConsent nextjs:app/login/pipeline.ts#prepareLogin nextjs:app/login/pipeline.ts#submitLogin nextjs:app/(google-login)/login/google/route.ts#POST nextjs:app/consent/decision/route.ts#POST nextjs:app/login/submit/route.ts#POST -->

ログインと同意の処理を、ページと Route Handler の両方が呼ぶ `pipeline.ts`（`prepareLogin()`、`submitLogin()`、`prepareConsent()`、`submitConsent()`）に出した。
Hono の `endpoints/login/pipeline.ts`、`endpoints/consent/pipeline.ts` と同じステップを同じ順に呼び、依存とマッパーの値を受け取って結果を返す。
ページ（`page.tsx`）は `transactionReferenceOf()` の値を、Route Handler（`submit/route.ts`、`decision/route.ts`）は `Request` のマッパーの値を渡し、返った結果を描くかリダイレクトにする。
Google でのログインの Route Handler も同じ形で、`completeGoogleLogin()` がステップを呼ぶ。
エラー画面へ移すときの文言は、共有のステップが返すものになった。
フォームの隠しフィールドの `transaction_id` が繰り返されたときは、マッパーが最後の値を読む。

テストを変えない理由: `pipeline.ts` の関数と `completeGoogleLogin()` を名指すテストは無い。Hono の `pipeline.ts` と同じステップを同じ順に呼ぶことを `step-order` の検査が確かめ、ステップごとの振る舞いは Hono のツリーのテストが確かめる。Next.js では、これらを呼ぶ `login/submit` と `consent/decision` の route.test.ts を新しい形に合わせて直した。

## GET, pendingRequestsScreen, respond, POST <!-- nextjs:app/(ciba)/ciba/route.ts#GET nextjs:app/(ciba)/ciba/screens.ts#pendingRequestsScreen nextjs:app/(ciba)/ciba/screens.ts#respond nextjs:app/(device-authorization-grant)/device/route.ts#GET nextjs:app/(device-authorization-grant)/device/route.ts#POST nextjs:app/(device-authorization-grant)/device/screens.ts#respond nextjs:app/(rp-initiated-logout)/logout/route.ts#GET nextjs:app/(rp-initiated-logout)/logout/route.ts#POST nextjs:app/(rp-initiated-logout)/logout/screens.ts#respond nextjs:app/(ciba)/ciba/approve/route.ts#POST nextjs:app/(ciba)/ciba/login/route.ts#POST nextjs:app/(device-authorization-grant)/device/approve/route.ts#POST nextjs:app/(device-authorization-grant)/device/login/route.ts#POST nextjs:app/(rp-initiated-logout)/logout/approve/route.ts#POST -->

機能の画面（CIBA の認証デバイス、デバイスの確認、ログアウト）の Route Handler を、Hono のページと同じ形にした。
Route Handler は `dependencies()` で依存を、マッパーでリクエストの値を取り出して共有のステップへ渡し、返った結果を `screens.ts` の `respond()` が画面にする。
フォームの本文を Route Handler が読むのをやめ、マッパーが `Request` から一度だけ読む。
`pendingRequestsScreen()` は、ストアを自分で読まずに、ステップが集めた保留中のリクエストを受け取る。
署名鍵を読み込めないときは、ステップを呼ばずに 503 を返す。

テストを変えない理由: 画面の応答は変えていない。関連するテストは、これらの画面をブラウザで通る E2E のテストで、期待が変わらないので書き換えない。ステップごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## idTokenHintJwks, contribute, defineEndpoint, step <!-- nextjs:app/_oidc-provider/id-token-hint-jwks.ts#idTokenHintJwks nextjs:app/_oidc-provider/endpoints/step.ts#contribute nextjs:app/_oidc-provider/endpoints/step.ts#defineEndpoint nextjs:app/_oidc-provider/endpoints/step.ts#step -->

ステップと機能の差し込みの記述（`step()`、`contribute()`、`defineEndpoint()`）を、Hono のツリーと同じ内容のファイルで Next.js のツリーにも置いた。
Next.js のステップと `endpoint.ts` が記述を持つので、CLI と地図は、Next.js のフローを Next.js のソースから組み立てる。
`idTokenHintJwks()` は、コンテキストの代わりに依存（署名鍵）を受け取る。

テストを変えない理由: 応答は変えていない。`idTokenHintJwks()` の振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`id-token-hint-jwks.test.ts`）が確かめている。`step()`、`contribute()`、`defineEndpoint()` は、受け取った記述をそのまま返す関数で、記述が Hono のツリーと同じであることを `lint-provider-layers.mjs`（`endpoint-differs`、`step-order`）が確かめる。

## verifyPresentedClientCredential, verifyPrivateKeyJwtAssertion, getClientKeyResolver, withRegisteredClientJwksUri, isSameOriginFormPost, urlTransactionIdOf <!-- nextjs:app/_oidc-provider/client-auth.ts#verifyPresentedClientCredential nextjs:app/_oidc-provider/client-auth.ts#verifyPrivateKeyJwtAssertion nextjs:app/_oidc-provider/client-jwks-uri.ts#getClientKeyResolver nextjs:app/_oidc-provider/client-jwks-uri.ts#withRegisteredClientJwksUri nextjs:app/_oidc-provider/cookies.ts#isSameOriginFormPost nextjs:app/_oidc-provider/cookies.ts#urlTransactionIdOf -->

クライアント認証、クライアントの鍵の取得、Cookie の照合を、Hono のツリーと同じ内容のファイルにした。
`provider.ts` を読み込むのをやめ、依存を引数で受け取る。
`isSameOriginFormPost()` と `urlTransactionIdOf()` は、`Request` ではなく、照合に使う値（`Origin` と `Sec-Fetch-Site` の値、URL の `transaction_id` の一覧）を受け取る。

テストを変えない理由: `isSameOriginFormPost()` と `urlTransactionIdOf()` の判断は変えていない。`urlTransactionIdOf()` は Hono のツリーの cookies.test.ts に足した検証が確かめ、`isSameOriginFormPost()` は二つのツリーの cookies.test.ts の既存の検証が同じ期待のまま通る。

## buildErrorResponse, buildSuccessResponse, isAuthorizationRequestParams, rawAuthorizationRequestOf, sessionRequestInputOf, plainQueryResponse, restoreResponseMode, responseTypeHandlerOf, supportedResponseTypes, completePromptNoneRequest, continueToLogin, createAuthorizationTransaction, issueAuthorizationCodeResponse, collectUniqueParams, parseAuthorizationRequest, parseAuthorizationRequestParams, resolveAuthorizationClient, resolveRedirectTarget, authorizationErrorOutcome, reuseExistingSession, rejectCombinedPromptNone, validateAuthorizationRequestParams, verifyIdTokenHint <!-- nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#buildErrorResponse nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#buildSuccessResponse nextjs:app/_oidc-provider/endpoints/authorize/outcome.ts#isAuthorizationRequestParams nextjs:app/_oidc-provider/endpoints/authorize/request.ts#rawAuthorizationRequestOf nextjs:app/_oidc-provider/endpoints/authorize/request.ts#sessionRequestInputOf nextjs:app/_oidc-provider/endpoints/authorize/response-mode.ts#plainQueryResponse nextjs:app/_oidc-provider/endpoints/authorize/response-mode.ts#restoreResponseMode nextjs:app/_oidc-provider/endpoints/authorize/response-type.ts#responseTypeHandlerOf nextjs:app/_oidc-provider/endpoints/authorize/response-type.ts#supportedResponseTypes nextjs:app/_oidc-provider/endpoints/authorize/steps/authenticate-silently.ts#completePromptNoneRequest nextjs:app/_oidc-provider/endpoints/authorize/steps/continue-to-login.ts#continueToLogin nextjs:app/_oidc-provider/endpoints/authorize/steps/create-transaction.ts#createAuthorizationTransaction nextjs:app/_oidc-provider/endpoints/authorize/steps/issue-authorization-code.ts#issueAuthorizationCodeResponse nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#collectUniqueParams nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequest nextjs:app/_oidc-provider/endpoints/authorize/steps/parse-request.ts#parseAuthorizationRequestParams nextjs:app/_oidc-provider/endpoints/authorize/steps/resolve-client.ts#resolveAuthorizationClient nextjs:app/_oidc-provider/endpoints/authorize/steps/resolve-redirect-uri.ts#resolveRedirectTarget nextjs:app/_oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome nextjs:app/_oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession nextjs:app/_oidc-provider/endpoints/authorize/steps/validate-prompt-combination.ts#rejectCombinedPromptNone nextjs:app/_oidc-provider/endpoints/authorize/steps/validate-request.ts#validateAuthorizationRequestParams nextjs:app/_oidc-provider/endpoints/authorize/steps/verify-id-token-hint.ts#verifyIdTokenHint -->

認可エンドポイントのステップ、結果、レスポンスモード、マッパーである。`authorize/route.ts` のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
`sessionRequestInputOf()` は、縁の `edge.ts` から認可エンドポイントのマッパー（`endpoints/authorize/request.ts`）へ移した。

テストを変えない理由: `restoreResponseMode()` は、同意の後で保存済みのレスポンスモードを復元する関数で、復元の中身は変えていない。関連するテストは `/consent/decision` を通る API と E2E のテストで、期待が変わらないので書き換えない。

## transactionErrorOutcome, authenticateEndUser, describeLoginScreen, discardSessionForFreshLogin, establishBrowserSession, handOffToConsent, loadTransaction, loadTransactionById, recordLoginFailure, rejectCrossOriginFormPost, validateLoginCsrfToken <!-- nextjs:app/_oidc-provider/endpoints/login/screen.ts#transactionErrorOutcome nextjs:app/_oidc-provider/endpoints/login/steps/authenticate-user.ts#authenticateEndUser nextjs:app/_oidc-provider/endpoints/login/steps/describe-login-screen.ts#describeLoginScreen nextjs:app/_oidc-provider/endpoints/login/steps/discard-session-for-fresh-login.ts#discardSessionForFreshLogin nextjs:app/_oidc-provider/endpoints/login/steps/establish-session.ts#establishBrowserSession nextjs:app/_oidc-provider/endpoints/login/steps/hand-off-to-consent.ts#handOffToConsent nextjs:app/_oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransaction nextjs:app/_oidc-provider/endpoints/login/steps/load-transaction.ts#loadTransactionById nextjs:app/_oidc-provider/endpoints/login/steps/record-login-failure.ts#recordLoginFailure nextjs:app/_oidc-provider/endpoints/login/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost nextjs:app/_oidc-provider/endpoints/login/steps/validate-csrf-token.ts#validateLoginCsrfToken -->

ログイン画面のステップである。ログインのページと `login/submit` の Route Handler に書いていた処理を置き換え、`login/pipeline.ts` が順に呼ぶ。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## transactionErrorOutcome, buildConsentRedirect, denyAuthorizationRequest, describeConsentScreen, issueConsentedAuthorizationCode, loadTransaction, recordConsentDecision, rejectCrossOriginFormPost, requireAuthenticatedSubject, validateConsentCsrfToken, validateConsentDecision <!-- nextjs:app/_oidc-provider/endpoints/consent/screen.ts#transactionErrorOutcome nextjs:app/_oidc-provider/endpoints/consent/steps/build-authorization-response.ts#buildConsentRedirect nextjs:app/_oidc-provider/endpoints/consent/steps/deny-authorization.ts#denyAuthorizationRequest nextjs:app/_oidc-provider/endpoints/consent/steps/describe-consent-screen.ts#describeConsentScreen nextjs:app/_oidc-provider/endpoints/consent/steps/issue-authorization-code.ts#issueConsentedAuthorizationCode nextjs:app/_oidc-provider/endpoints/consent/steps/load-transaction.ts#loadTransaction nextjs:app/_oidc-provider/endpoints/consent/steps/record-consent.ts#recordConsentDecision nextjs:app/_oidc-provider/endpoints/consent/steps/reject-cross-origin-post.ts#rejectCrossOriginFormPost nextjs:app/_oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts#requireAuthenticatedSubject nextjs:app/_oidc-provider/endpoints/consent/steps/validate-csrf-token.ts#validateConsentCsrfToken nextjs:app/_oidc-provider/endpoints/consent/steps/validate-decision.ts#validateConsentDecision -->

同意画面のステップである。同意のページと `consent/decision` の Route Handler に書いていた処理を置き換え、`consent/pipeline.ts` が順に呼ぶ。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## buildDiscoveryMetadata, collectAdvertisedSigningKeys, respondDiscovery, collectPublishedKeys, buildJwksDocument, respondJwks <!-- nextjs:app/_oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata nextjs:app/_oidc-provider/endpoints/discovery/steps/collect-signing-algorithms.ts#collectAdvertisedSigningKeys nextjs:app/_oidc-provider/endpoints/discovery/steps/respond.ts#respondDiscovery nextjs:app/_oidc-provider/endpoints/jwks/steps/collect-public-keys.ts#collectPublishedKeys nextjs:app/_oidc-provider/endpoints/jwks/steps/export-jwks.ts#buildJwksDocument nextjs:app/_oidc-provider/endpoints/jwks/steps/respond.ts#respondJwks -->

ディスカバリーと JWKS のステップである。`.well-known/openid-configuration` と `.well-known/jwks.json` の Route Handler に書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## tokenRequestOf, authenticateTokenClient, buildTokenResponse, issueAccessToken, issueIdToken, isFormUrlEncoded, isTokenRequestParams, parseTokenRequest, persistAccessToken, resolveTokenAcrAmr, resolveTokenSubject, respondTokenError, respondToken, selectTokenSigningKeys, validateAuthorizationCodeGrant, validateTokenGrantType <!-- nextjs:app/_oidc-provider/endpoints/token/request.ts#tokenRequestOf nextjs:app/_oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient nextjs:app/_oidc-provider/endpoints/token/steps/build-token-response.ts#buildTokenResponse nextjs:app/_oidc-provider/endpoints/token/steps/issue-access-token.ts#issueAccessToken nextjs:app/_oidc-provider/endpoints/token/steps/issue-id-token.ts#issueIdToken nextjs:app/_oidc-provider/endpoints/token/steps/parse-request.ts#isFormUrlEncoded nextjs:app/_oidc-provider/endpoints/token/steps/parse-request.ts#isTokenRequestParams nextjs:app/_oidc-provider/endpoints/token/steps/parse-request.ts#parseTokenRequest nextjs:app/_oidc-provider/endpoints/token/steps/persist-access-token.ts#persistAccessToken nextjs:app/_oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr nextjs:app/_oidc-provider/endpoints/token/steps/resolve-subject.ts#resolveTokenSubject nextjs:app/_oidc-provider/endpoints/token/steps/respond-error.ts#respondTokenError nextjs:app/_oidc-provider/endpoints/token/steps/respond.ts#respondToken nextjs:app/_oidc-provider/endpoints/token/steps/select-signing-keys.ts#selectTokenSigningKeys nextjs:app/_oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts#validateAuthorizationCodeGrant nextjs:app/_oidc-provider/endpoints/token/steps/validate-grant-type.ts#validateTokenGrantType -->

トークンエンドポイントのステップとマッパーである。`token/route.ts` のブロックに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## userInfoRequestOf, buildUserInfoResponse, parseUserInfoRequest, readBearerToken, resolveUserInfoToken, resolveUserInfoResponseClaims, respondUserInfoError, respondUserInfo <!-- nextjs:app/_oidc-provider/endpoints/userinfo/request.ts#userInfoRequestOf nextjs:app/_oidc-provider/endpoints/userinfo/steps/build-response.ts#buildUserInfoResponse nextjs:app/_oidc-provider/endpoints/userinfo/steps/parse-access-token.ts#parseUserInfoRequest nextjs:app/_oidc-provider/endpoints/userinfo/steps/parse-access-token.ts#readBearerToken nextjs:app/_oidc-provider/endpoints/userinfo/steps/resolve-access-token.ts#resolveUserInfoToken nextjs:app/_oidc-provider/endpoints/userinfo/steps/resolve-claims.ts#resolveUserInfoResponseClaims nextjs:app/_oidc-provider/endpoints/userinfo/steps/respond-error.ts#respondUserInfoError nextjs:app/_oidc-provider/endpoints/userinfo/steps/respond.ts#respondUserInfo -->

UserInfo エンドポイントのステップとマッパーである。`userinfo/route.ts` のブロックと `userinfo/response.ts` に書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
レスポンスを作る関数は、`Response` ではなくレスポンスの記述を返す。

テストを変えない理由: 署名鍵を読み込めるときの応答は変えていない。Next.js の `userinfo/route.test.ts` は新しい形に合わせて直してあり、関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`endpoints/userinfo/` の下）が確かめている。

## noStore, authenticateCibaClient, createBackchannelAuthenticationRequest, isFormUrlEncoded, parseBackchannelAuthenticationRequest, respondBackchannelAuthenticationError, respondBackchannelAuthentication, validateCibaClientScope, listPendingRequests, prepareCibaDevice, backchannelAuthenticationRequestOf, cibaDeviceRequestOf, redeemCibaRequest, verificationFailure <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/response.ts#noStore nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/authenticate-client.ts#authenticateCibaClient nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/create-request.ts#createBackchannelAuthenticationRequest nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request.ts#isFormUrlEncoded nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/parse-request.ts#parseBackchannelAuthenticationRequest nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond-error.ts#respondBackchannelAuthenticationError nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/respond.ts#respondBackchannelAuthentication nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/steps/validate-client-scope.ts#validateCibaClientScope nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#listPendingRequests nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/steps/prepare-device.ts#prepareCibaDevice nextjs:app/_oidc-provider/features/ciba/request.ts#backchannelAuthenticationRequestOf nextjs:app/_oidc-provider/features/ciba/request.ts#cibaDeviceRequestOf nextjs:app/_oidc-provider/features/ciba/steps/dispatch-ciba.ts#redeemCibaRequest nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/outcome.ts#verificationFailure -->

CIBAの機能の、バックチャネル認証エンドポイントと認証デバイスの画面のステップ、マッパー、`grant_type` の振り分けである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## issueClientCredentialsToken <!-- nextjs:app/_oidc-provider/features/client-credentials/steps/dispatch-client-credentials.ts#issueClientCredentialsToken -->

クライアントクレデンシャルの機能の、`grant_type=client_credentials` の振り分けである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## noStore, authenticateDeviceClient, issueDeviceCodes, isFormUrlEncoded, parseDeviceAuthorizationRequest, respondDeviceAuthorizationError, respondDeviceAuthorization, validateDeviceAuthorizationRequest, remainingTtlSeconds, submitDeviceUserCode, deviceAuthorizationRequestOf, deviceUserCodeSubmissionOf, formFieldOf, redeemDeviceCode, verificationFailure <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/response.ts#noStore nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/authenticate-client.ts#authenticateDeviceClient nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/issue-device-code.ts#issueDeviceCodes nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request.ts#isFormUrlEncoded nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/parse-request.ts#parseDeviceAuthorizationRequest nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond-error.ts#respondDeviceAuthorizationError nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/respond.ts#respondDeviceAuthorization nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request.ts#validateDeviceAuthorizationRequest nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#remainingTtlSeconds nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/submit-user-code.ts#submitDeviceUserCode nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceAuthorizationRequestOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeSubmissionOf nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#formFieldOf nextjs:app/_oidc-provider/features/device-authorization-grant/steps/dispatch-device-code.ts#redeemDeviceCode nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/outcome.ts#verificationFailure -->

デバイス認可グラントの機能の、デバイス認可エンドポイントと確認画面のステップ、マッパー、`grant_type` の振り分けである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## parEndpointRejectionOf, tokenEndpointErrorOf, verifyDpopRequestProof, dpopProofOf, authorizationServerNonceOf, provideDpopNonce, requireDpopNonce, resourceServerNonceOf, bindPushedDpopKey, formBodyHasAccessToken, readDpopUserInfoRequest, requireTokenDpopNonce, requirePushedDpopNonce, registerDpopClientMetadata, boundGrantRecordOf, validateDpopGrantBinding, validateDpopJktParameter, verifyDpopTokenRequest <!-- nextjs:app/_oidc-provider/features/dpop/error-responses.ts#parEndpointRejectionOf nextjs:app/_oidc-provider/features/dpop/error-responses.ts#tokenEndpointErrorOf nextjs:app/_oidc-provider/features/dpop/proof.ts#verifyDpopRequestProof nextjs:app/_oidc-provider/features/dpop/request.ts#dpopProofOf nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#authorizationServerNonceOf nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#provideDpopNonce nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#requireDpopNonce nextjs:app/_oidc-provider/features/dpop/server-nonce.ts#resourceServerNonceOf nextjs:app/_oidc-provider/features/dpop/steps/bind-pushed-dpop-key.ts#bindPushedDpopKey nextjs:app/_oidc-provider/features/dpop/steps/read-dpop-access-token.ts#formBodyHasAccessToken nextjs:app/_oidc-provider/features/dpop/steps/read-dpop-access-token.ts#readDpopUserInfoRequest nextjs:app/_oidc-provider/features/dpop/steps/require-dpop-nonce.ts#requireTokenDpopNonce nextjs:app/_oidc-provider/features/dpop/steps/require-pushed-dpop-nonce.ts#requirePushedDpopNonce nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-client-metadata.ts#registerDpopClientMetadata nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#boundGrantRecordOf nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-grant-binding.ts#validateDpopGrantBinding nextjs:app/_oidc-provider/features/dpop/steps/validate-dpop-jkt.ts#validateDpopJktParameter nextjs:app/_oidc-provider/features/dpop/steps/verify-dpop-proof.ts#verifyDpopTokenRequest -->

DPoPの機能の、証明の検証、ノンス、鍵への束縛のステップとマッパーである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
`DPoP-Nonce` ヘッダーは、ハンドラーが持つ `responseHeaders` に書く。
インスタンスごとのノンスの鍵は `shared()` で `globalThis` に置くので、Route Handler とページがこのモジュールを別々に読み込んでも同じ鍵を使う。
環境変数（`OIDC_DPOP_NONCE_SECRET`）を読むのは、縁の `features/dpop/feature.ts` である。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## registrationResponseOf, checkRegistrationRequestHeaders, parseRegistrationRequest, respondRegistrationError, respondRegistration, inventoryCapError, storeRegisteredClient, signingAlgsOf, validateRegistrationMetadata, verifyRegistrationAccess, resolveRegistrationMetadata, registrationRequestBodyOf, registrationRequestHeadersOf, extendDynamicClientRegistrationConfig <!-- nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/response.ts#registrationResponseOf nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/check-request-headers.ts#checkRegistrationRequestHeaders nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/parse-request.ts#parseRegistrationRequest nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond-error.ts#respondRegistrationError nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/respond.ts#respondRegistration nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts#inventoryCapError nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/store-client.ts#storeRegisteredClient nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#signingAlgsOf nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/validate-metadata.ts#validateRegistrationMetadata nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-initial-access-token.ts#verifyRegistrationAccess nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/steps/verify-software-statement.ts#resolveRegistrationMetadata nextjs:app/_oidc-provider/features/dynamic-client-registration/request.ts#registrationRequestBodyOf nextjs:app/_oidc-provider/features/dynamic-client-registration/request.ts#registrationRequestHeadersOf nextjs:app/_oidc-provider/features/dynamic-client-registration/config.ts#extendDynamicClientRegistrationConfig -->

動的クライアント登録の機能の、登録エンドポイントのステップとマッパーである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
登録エンドポイントは、ボディを読む前にヘッダーを確かめる `[check-request-headers]` のステップを持つ（Hono と同じ）。
`extendDynamicClientRegistrationConfig()` が書き換える設定のオブジェクトは、`shared()` で `globalThis` に置く（Route Handler とページがこのモジュールを別々に読み込んでも、同じ設定を使う）。

テストを変えない理由: 署名鍵を読み込めるときの応答は変えていない。Next.js の `register/route.test.ts` は新しい形に合わせて直してあり、関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテスト（`features/dynamic-client-registration/` の下）が確かめている。

## createFormPostResponseMode <!-- nextjs:app/_oidc-provider/features/form-post-response-mode/response-mode.ts#createFormPostResponseMode -->

`form_post` のレスポンスモードの機能の、レスポンスモードの実装である。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

## verifyGoogleLoginCallback <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/steps/verify-google-callback.ts#verifyGoogleLoginCallback -->

Google でのログインの機能の、Google からのコールバックを検証するステップである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
環境変数から設定を読む `readGoogleLoginConfig()` は、縁の `features/google-login/feature.ts` に置いた。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## issueHybridConsentResponse, validateHybridRequest, issueHybridIdToken, issueHybridTokens <!-- nextjs:app/_oidc-provider/features/hybrid-flow/steps/issue-hybrid-response.ts#issueHybridConsentResponse nextjs:app/_oidc-provider/features/hybrid-flow/steps/validate-hybrid-request.ts#validateHybridRequest nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridIdToken nextjs:app/_oidc-provider/features/hybrid-flow/tokens.ts#issueHybridTokens -->

ハイブリッドフローの機能の、リクエストの検証とトークンの発行である。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 発行と署名の中身は変えていない。Next.js のツリーにあったこれらの関数のテストは、Hono のツリーの同じ内容のファイルのテストと重なるので消し、Hono のツリーのテストが確かめる。

## resolveTrustedIdentityProviders, issueIdJag, rejectTokenExchangeWithoutFeature, redeemIdJag <!-- nextjs:app/_oidc-provider/features/id-jag/config.ts#resolveTrustedIdentityProviders nextjs:app/_oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#issueIdJag nextjs:app/_oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.ts#rejectTokenExchangeWithoutFeature nextjs:app/_oidc-provider/features/id-jag/steps/dispatch-id-jag-redemption.ts#redeemIdJag -->

ID-JAGの機能の、発行と引き換えの振り分け、信頼する IdP の解決である。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## issueImplicitConsentResponse, validateImplicitRequest, issueImplicitAccessToken, issueImplicitTokens, resolveImplicitAcrAmr, selectImplicitSigningKeys <!-- nextjs:app/_oidc-provider/features/implicit-flow/steps/issue-implicit-response.ts#issueImplicitConsentResponse nextjs:app/_oidc-provider/features/implicit-flow/steps/validate-implicit-request.ts#validateImplicitRequest nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#issueImplicitAccessToken nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#issueImplicitTokens nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#resolveImplicitAcrAmr nextjs:app/_oidc-provider/features/implicit-flow/tokens.ts#selectImplicitSigningKeys -->

インプリシットフローの機能の、リクエストの検証とトークンの発行である。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 発行と署名の中身は変えていない。Next.js のツリーにあったこれらの関数のテストは、Hono のツリーの同じ内容のファイルのテストと重なるので消し、Hono のツリーのテストが確かめる。

## authenticateIntrospectionClient, describeIntrospectedToken, isFormUrlEncoded, parseIntrospectionRequest, resolveIntrospectedToken, respondIntrospectionError, respondIntrospection, introspectionRequestOf <!-- nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/authenticate-client.ts#authenticateIntrospectionClient nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/build-response.ts#describeIntrospectedToken nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/parse-request.ts#isFormUrlEncoded nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/parse-request.ts#parseIntrospectionRequest nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/resolve-token.ts#resolveIntrospectedToken nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/respond-error.ts#respondIntrospectionError nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/steps/respond.ts#respondIntrospection nextjs:app/_oidc-provider/features/introspection/request.ts#introspectionRequestOf -->

イントロスペクションの機能の、イントロスペクションエンドポイントのステップとマッパーである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## selectJarmSigningKey, resolveJarmResponseContext <!-- nextjs:app/_oidc-provider/features/jarm/response-mode.ts#selectJarmSigningKey nextjs:app/_oidc-provider/features/jarm/steps/resolve-jarm-response-mode.ts#resolveJarmResponseContext -->

JARMの機能の、レスポンスモードの解釈と署名鍵の選択である。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

## introspectionAcceptOf, signIntrospectionResponse <!-- nextjs:app/_oidc-provider/features/jwt-introspection-response/request.ts#introspectionAcceptOf nextjs:app/_oidc-provider/features/jwt-introspection-response/steps/sign-response.ts#signIntrospectionResponse -->

JWT のイントロスペクションレスポンスの機能の、`Accept` のマッパーと署名のステップである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 発行と署名の中身は変えていない。Next.js のツリーにあったこれらの関数のテストは、Hono のツリーの同じ内容のファイルのテストと重なるので消し、Hono のツリーのテストが確かめる。

## authenticatePushingClient, isFormUrlEncoded, parsePushedAuthorizationRequest, respondParError, respondPar, storePushedRequest, validatePushedRequest, pushedAuthorizationRequestOf, resolvePushedAuthorizationRequest <!-- nextjs:app/_oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts#authenticatePushingClient nextjs:app/_oidc-provider/features/par/endpoints/par/steps/parse-request.ts#isFormUrlEncoded nextjs:app/_oidc-provider/features/par/endpoints/par/steps/parse-request.ts#parsePushedAuthorizationRequest nextjs:app/_oidc-provider/features/par/endpoints/par/steps/respond-error.ts#respondParError nextjs:app/_oidc-provider/features/par/endpoints/par/steps/respond.ts#respondPar nextjs:app/_oidc-provider/features/par/endpoints/par/steps/store-request.ts#storePushedRequest nextjs:app/_oidc-provider/features/par/endpoints/par/steps/validate-request.ts#validatePushedRequest nextjs:app/_oidc-provider/features/par/request.ts#pushedAuthorizationRequestOf nextjs:app/_oidc-provider/features/par/steps/resolve-pushed-request.ts#resolvePushedAuthorizationRequest -->

PARの機能の、PAR エンドポイントのステップとマッパー、`request_uri` の展開である。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## decideRefreshTokenIssuance, issueRefreshToken, revokeRotatedRefreshToken, validateRefreshTokenGrant <!-- nextjs:app/_oidc-provider/features/refresh-token/steps/decide-refresh-token-issuance.ts#decideRefreshTokenIssuance nextjs:app/_oidc-provider/features/refresh-token/steps/issue-refresh-token.ts#issueRefreshToken nextjs:app/_oidc-provider/features/refresh-token/steps/revoke-rotated-refresh-token.ts#revokeRotatedRefreshToken nextjs:app/_oidc-provider/features/refresh-token/steps/validate-refresh-token-grant.ts#validateRefreshTokenGrant -->

リフレッシュトークンの機能の、発行、検証、ローテーションのステップである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## fetchRequestUri, resolveRequestObject <!-- nextjs:app/_oidc-provider/features/request-object/steps/fetch-request-uri.ts#fetchRequestUri nextjs:app/_oidc-provider/features/request-object/steps/resolve-request-object.ts#resolveRequestObject -->

リクエストオブジェクトの機能の、取得と検証のステップである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

## noStore, authenticateRevocationClient, isFormUrlEncoded, parseRevocationRequest, resolveRevocationTokenTarget, respondRevocationError, respondRevocation, revokeToken, revocationRequestOf <!-- nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/response.ts#noStore nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/authenticate-client.ts#authenticateRevocationClient nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/parse-request.ts#isFormUrlEncoded nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/parse-request.ts#parseRevocationRequest nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/resolve-token.ts#resolveRevocationTokenTarget nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/respond-error.ts#respondRevocationError nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/respond.ts#respondRevocation nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/steps/revoke-token.ts#revokeToken nextjs:app/_oidc-provider/features/revocation/request.ts#revocationRequestOf -->

トークンの失効の機能の、失効エンドポイントのステップとマッパーである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## processEndSessionRequest, endSessionFormRequestOf, endSessionQueryRequestOf <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/steps/process-end-session-request.ts#processEndSessionRequest nextjs:app/_oidc-provider/features/rp-initiated-logout/request.ts#endSessionFormRequestOf nextjs:app/_oidc-provider/features/rp-initiated-logout/request.ts#endSessionQueryRequestOf -->

RP 起点のログアウトの機能の、ログアウトのリクエストを処理するステップとマッパーである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## exchangeToken <!-- nextjs:app/_oidc-provider/features/token-exchange/steps/dispatch-token-exchange.ts#exchangeToken -->

トークン交換の機能の、`grant_type` の振り分けである。機能の Route Handler のブロックと Next.js だけのヘルパーに書いていた処理を置き換えた。
Hono のツリーの同じパスのファイルと同じ内容で、同じであることは `lint-provider-layers.mjs`（`shared-file-differs`）が確かめる。
依存（`deps`）とマッパーが取り出した値を受け取り、`Request` も `next/headers` も読まない。
起動時にアプリが書き換える設定のオブジェクト（`config.ts`）は、`shared()` で `globalThis` に置く。

テストを変えない理由: 応答は変えていない。関連するテストは、Next.js の OP へ同じリクエストを送る API と E2E のテストで、期待が変わらないので書き換えない。関数ごとの振る舞いは、Hono のツリーの同じ内容のファイルのテストが確かめている。
