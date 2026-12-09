# Provider のロジックをフレームワークから引きはがせる形にする

OP のステップと、その下の関数が、フレームワークのコンテキスト（Hono の `c`）と Web 標準の `Request` / `Response` を受け取らない形にした。
フレームワークに触れてよいのは縁（ルーティング、ハンドラー、マッパー、レスポンスの組み立て、画面の描画、依存の組み立て）だけである。
設計は `apps/map/docs/design-provider-logic-off-the-framework.md` にある。
この変更で形を変えたのは Hono のツリー（Express と Fastify の出力の元でもある）で、Next.js のツリーはまだ移していない。
層の境界は `.github/scripts/lint-provider-layers.mjs` が検査し、Next.js の未移行のファイルは `.github/scripts/provider-layers-allowlist.json` に載る。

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

## sessionRequestInputOf <!-- nextjs:app/_oidc-provider/edge.ts#sessionRequestInputOf -->

Next.js の認可エンドポイントが、セッションのリゾルバへ渡す値をリクエストから取り出す。
`Cookie` ヘッダーの値は OP が入れ、ほかの値は `provider.ts` の `customSessionRequestInputOf()` が足す（既定は何も足さない）。
Hono の `endpoints/authorize/request.ts` の同じ名前のマッパーに当たる。
Next.js の認可のステップを共有のファイルに移すまでは、縁の `edge.ts` に置く。

## authorize <!-- nextjs:app/authorize/route.ts#authorize -->

`[authenticate-silently]` と `[reuse-session]` のブロックが、セッションのリゾルバに `Request` を渡さず、`sessionRequestInputOf(request, edge)` の値を渡す。
ブロックの並びと応答は変わらない。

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

## loadSigningKeys <!-- hono:oidc-provider/app.ts#loadSigningKeys -->

署名鍵の読み込みと検証を `setRequestContext()` から切り出した。
失敗を依存の組み立ての前で止めるためで、テストの依存（`providerDependencies()`）も同じ関数を通る。

## createApp <!-- hono:oidc-provider/app.ts#createApp -->

オプションの型を `OidcProviderAppOptions` にした。
アプリが `SessionRequestInput` に値を足したときだけ、`customSessionRequestInputOf` が必須になる。

## createProviderEdge, emptySessionRequestInput

リクエストを読む関数を持つ値（`ProviderEdge`）を、依存とは別に作る。
ステップに `Request` を渡さないためで、縁の値を受け取るのは認可エンドポイントのブロック関数だけである。
`customSessionRequestInputOf` が渡されていなければ、空のオブジェクトを返す関数を使う。

## dependenciesOf, edgeOf, sendResponse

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

## applyContextOf

機能の `context` フックに、リクエストコンテキストではなく、そこまでに組み立てた依存（`input.deps`）と実行環境の値を渡す。
フックが返した値は依存に重なる。
生成されたコードで自作の機能を持つ人は、フックの引数を読み替える必要がある。

## describeLoginScreen, loginPageParams, renderLoginMethods, loginMethodViewsOf, buildGoogleSignIn

ログインの方法を、共有の側の「何を表示するか」（`LoginMethod.describe()`。依存を読んで表示用の値を返す）と、縁の側の「どう描くか」（`LoginMethodView.render()`）に分けた。
ステップは JSX もフレームワークのコンテキストも扱わず、ログイン画面のページが、返ってきた表示用の値を `id` の合うビューで描く。

## isSameOriginFormPost, urlTransactionIdOf

画面のステップが `Request` を受け取らないように、照合に使う値だけを受け取る形にした。
`urlTransactionIdOf()` は URL の `transaction_id` の値の一覧から、`isSameOriginFormPost()` は `Origin` と `Sec-Fetch-Site` の値から判断する。
判断の中身は変えていない。

テストを変えない理由: `isSameOriginFormPost()` の判断は変えておらず、cookies.test.ts の既存の検証は、引数をヘッダーの値に替えただけで同じ期待のまま通る。

## parEndpointRejectionOf, verifyDpopRequestProof, provideDpopNonce, requireDpopNonce, bindPushedDpopKey, readDpopUserInfoRequest, requireTokenDpopNonce, requirePushedDpopNonce, verifyDpopTokenRequest

`DPoP-Nonce` ヘッダーを、コンテキストに直接書かずに、ハンドラーが持つ `responseHeaders` に書く。
ノンスを確かめた時刻（`dpopNonceCheckedAt`）も、コンテキストに置かずに戻り値で返す。
証明の検証は、リクエストではなく、マッパーが取り出した `DPoP` ヘッダーの値とメソッドを受け取る。

## formBodyHasAccessToken <!-- hono:oidc-provider/features/dpop/steps/read-dpop-access-token.ts#formBodyHasAccessToken -->

ボディをもう一度読まずに、マッパーが一度だけ読んだボディの文字列を受け取る。

テストを変えない理由: ファイルの中だけの関数で、`readDpopUserInfoRequest()` のテストが、フォームのボディにアクセストークンがある場合を同じ期待で確かめている。

## rawAuthorizationRequestOf, tokenRequestOf, userInfoRequestOf, backchannelAuthenticationRequestOf, cibaDecisionSubmissionOf, cibaDeviceRequestOf, cibaLoginSubmissionOf, formFieldOf, deviceAuthorizationRequestOf, deviceDecisionSubmissionOf, deviceLoginSubmissionOf, deviceUserCodeSubmissionOf, dpopProofOf, registrationRequestBodyOf, registrationRequestHeadersOf, introspectionRequestOf, introspectionAcceptOf, pushedAuthorizationRequestOf, revocationRequestOf, endSessionFormRequestOf, endSessionQueryRequestOf, logoutApprovalOf, consentRequestOf, consentSubmissionOf, loginRequestOf, loginSubmissionOf, googleLoginCallbackOf

エンドポイントがリクエストから読む値を取り出す、縁の関数（マッパー）である。
値を取り出すだけで、検証せず、依存を読まず、例外を投げない。
検証はステップがする。
ボディはここで一度だけ読み、読めなかったときは `null`（フォームのフィールドは空）にする。
ステップと、その下の関数は `Request` を受け取らない。

テストを変えない理由: `formFieldOf()` はファイルの中だけの関数で、同じファイルのマッパーのテスト（request.test.ts）が、フィールドが無いとき、繰り返されたとき、フォームとして読めないときを確かめている。

## discovery, serveJwks, token, userinfo, requestBackchannelAuthentication, authorizeDevice, introspect, pushAuthorizationRequest, revoke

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

## handleAuthorizationRequest, screenUrl, consentScreenUrl

画面のページ（縁）は、依存を `dependenciesOf(c)` で、リクエストの値をマッパーで取り出してステップへ渡し、返った結果を描くだけにした。
フォームの本文をページが `c.req.parseBody()` で読むのをやめ、マッパーが `Request` から一度だけ読む。
認可エンドポイントのページだけは、セッションのリゾルバへ渡す値を作るために縁の値（`edgeOf(c)`）も渡す。

## processAuthorizationRequest, prepareConsent, submitConsent, prepareLogin, submitLogin, completeGoogleLogin

画面のパイプラインを、依存とリクエストの値を受け取る関数にした。
フレームワークのコンテキストも `Request` も受け取らないので、Next.js のページと Server Action を移すときに、同じ関数を呼べる。
`processAuthorizationRequest()` だけは `Request` と縁の値を受け取り、最初のブロックでマッパーに渡す。
マーカーの行とステップの順は変えていない。

## authorizationErrorOutcome, respondDiscovery, respondJwks, buildTokenResponse, respondTokenError, respondToken, buildUserInfoResponse, respondUserInfoError, respondUserInfo, noStore, respondBackchannelAuthenticationError, respondBackchannelAuthentication, respondDeviceAuthorizationError, respondDeviceAuthorization, registrationResponseOf, respondRegistrationError, respondRegistration, respondIntrospectionError, respondIntrospection, signIntrospectionResponse, respondParError, respondPar, respondRevocationError, respondRevocation

レスポンスを自分で送らずに、レスポンスの記述（`EndpointResponse`。ステータス、ヘッダー、本文）を返す。
送るのは縁の `sendResponse()` である。
Next.js を移すときは、`toResponse()` が同じ記述から作る。
ステータス、ヘッダー、本文の中身は変えていない。

テストを変えない理由: `noStore()` はファイルの中だけの関数で、応答のヘッダーは変えていない。各エンドポイントの respond のテストと pipeline.test.ts が `Cache-Control: no-store` を同じ期待で確かめている。

## issueHybridConsentResponse, issueHybridIdToken, issueHybridTokens, issueImplicitConsentResponse, issueImplicitAccessToken, issueImplicitTokens, resolveImplicitAcrAmr, selectImplicitSigningKeys

コンテキストの代わりに依存を引数で受け取る。
発行するトークンと認可レスポンスは変えていない。

テストを変えない理由: 引数を依存に替えただけで、発行の中身は変えていない。`issueImplicitTokens()` と `issueHybridTokens()` のテスト（tokens.test.ts）と各ステップのテストが、依存を渡す形に替えて同じ期待のまま通る。

## validateDeviceAuthorizationRequest <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/steps/validate-request.ts#validateDeviceAuthorizationRequest -->

コンテキストの代わりに、依存（`config`）を引数で受け取る。
検証の中身は変えていない。

テストを変えない理由: 検証の中身は変えていない。validate-request.test.ts の検証は、コンテキストの代わりに依存を渡すように替えただけで、同じ期待のまま通る。

## verifyPresentedClientCredential, verifyPrivateKeyJwtAssertion, getClientKeyResolver, withRegisteredClientJwksUri, restoreResponseMode, createAuthorizationTransaction, issueAuthorizationCodeResponse, parseAuthorizationRequestParams, resolveAuthorizationClient, rejectCombinedPromptNone, validateAuthorizationRequestParams, buildConsentRedirect, denyAuthorizationRequest, describeConsentScreen, issueConsentedAuthorizationCode, loadTransaction, recordConsentDecision, rejectCrossOriginFormPost, requireAuthenticatedSubject, buildDiscoveryMetadata, collectAdvertisedSigningKeys, collectPublishedKeys, authenticateEndUser, discardSessionForFreshLogin, establishBrowserSession, handOffToConsent, loadTransactionById, recordLoginFailure, authenticateTokenClient, issueAccessToken, issueIdToken, parseTokenRequest, persistAccessToken, resolveTokenAcrAmr, resolveTokenSubject, selectTokenSigningKeys, validateAuthorizationCodeGrant, parseUserInfoRequest, resolveUserInfoToken, resolveUserInfoResponseClaims, authenticateCibaClient, createBackchannelAuthenticationRequest, parseBackchannelAuthenticationRequest, listPendingRequests, prepareCibaDevice, submitCibaDecision, submitCibaLogin, redeemCibaRequest, issueClientCredentialsToken, authenticateDeviceClient, issueDeviceCodes, parseDeviceAuthorizationRequest, submitDeviceDecision, submitDeviceLogin, submitDeviceUserCode, redeemDeviceCode, registerDpopClientMetadata, boundGrantRecordOf, validateDpopGrantBinding, parseRegistrationRequest, storeRegisteredClient, validateRegistrationMetadata, verifyRegistrationAccess, resolveRegistrationMetadata, verifyGoogleLoginCallback, issueIdJag, redeemIdJag, authenticateIntrospectionClient, parseIntrospectionRequest, resolveIntrospectedToken, resolveJarmResponseContext, authenticatePushingClient, parsePushedAuthorizationRequest, storePushedRequest, validatePushedRequest, resolvePushedAuthorizationRequest, decideRefreshTokenIssuance, issueRefreshToken, revokeRotatedRefreshToken, validateRefreshTokenGrant, fetchRequestUri, resolveRequestObject, authenticateRevocationClient, parseRevocationRequest, resolveRevocationTokenTarget, revokeToken, approveLogout, processEndSessionRequest, exchangeToken

フレームワークのコンテキスト（Hono の `c`）の代わりに、使う依存だけを `deps: Pick<ProviderDependencies, …>` で受け取る。
リクエストから読む値は、マッパーが取り出したものを引数で受け取る。
どの依存を使うかが型に出るので、テストは依存と値を直接渡せる。
Next.js を移すときにも、同じ関数を呼べる。
処理の中身と、返す値・投げるエラーは変えていない。
