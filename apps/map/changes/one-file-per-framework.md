# フレームワークに依存するファイルを 1 つにする

生成した OP をほかのフレームワークへ移すときに、書き直すファイルを 1 つにした。
Hono は `hono.ts`、Express は `express.ts`、Fastify は `fastify.ts`、Next.js は `_oidc-provider/nextjs.ts` である。
このファイルが、フレームワークのリクエストを OP が受け取る値（`ProviderRequest`）にして渡し、OP が返した値（`ProviderResponse`）をフレームワークのレスポンスにする。
どちらもフレームワークにも Fetch API にも依存しない値で、OP の中では `Request` と `Response` を組み立てない。
設計と、採らなかった案は `apps/map/docs/design-one-file-per-framework.md` にある。

変えた関数の多くは、受け取る値を `c` や `NextRequest` から `{ request, deps, edge }` に替えたか、置き場所を移しただけである。
作り直す前と後の OP に同じリクエストを送り、ステータス、ヘッダー、ボディを比べた。受け入れた差は設計文書の「挙動が変わる点」に書いた。

## applyOidc、toHonoResponse、toProviderRequest <!-- hono:oidc-provider/hono.ts#applyOidc hono:oidc-provider/hono.ts#toHonoResponse hono:oidc-provider/hono.ts#toProviderRequest hono:web/express.ts#applyOidc hono:web/express.ts#toProviderRequest hono:web/fastify.ts#applyOidc hono:web/fastify.ts#toProviderRequest -->

フレームワークを知っているのは、この 3 つのファイルだけである。
パスの登録、リクエストの変換、レスポンスの変換だけを書き、ほかの処理は `createProvider()` が返す `handle()` に任せる。
`toHonoResponse()` がヘッダーを `c.header()` で一つずつ書くのは、`hono/cors` のようなミドルウェアが先に書いたヘッダーに、OP の CORS と `Cache-Control` を上書きさせないためである。
`toProviderRequest()` が HEAD を GET にして渡すのは、`hono/etag` がボディから `ETag` を作れるようにするためである。

## createProvider、dependenciesFor、resolveProviderStores <!-- hono:oidc-provider/app.ts#createProvider hono:oidc-provider/app.ts#dependenciesFor hono:oidc-provider/app.ts#resolveProviderStores -->

`createApp()` と、依存を組み立てていたミドルウェアの代わりである。
Hono のアプリではなく、ルートの一覧と、`ProviderRequest` に `ProviderResponse` で応答する関数を返すので、どのフレームワークからも呼べる。
`storage` オプションの関数も、Hono の `Context` ではなく `ProviderRequest` を受け取る。

## createDatabase <!-- hono:oidc-provider/db/kv/instance.ts#createDatabase hono:oidc-provider/db/memory/database.ts#createDatabase hono:oidc-provider/db/sql/instance.ts#createDatabase nextjs:app/_oidc-provider/db/memory/database.ts#createDatabase -->

Hono の `Context` の代わりに `ProviderRequest` を受け取る。
`env` という名前を残したので、`c.env.DB` のようにバインディングを読むコードはそのまま動く。

## corsHeaders、corsPolicyOf、resolveCorsOrigin、answer、handlerFor、serveRoute、signingKeysUnavailable <!-- hono:oidc-provider/cors.ts#corsHeaders hono:oidc-provider/cors.ts#corsPolicyOf hono:oidc-provider/cors.ts#resolveCorsOrigin hono:oidc-provider/endpoints/serve.ts#answer hono:oidc-provider/endpoints/serve.ts#handlerFor hono:oidc-provider/endpoints/serve.ts#serveRoute hono:oidc-provider/endpoints/serve.ts#signingKeysUnavailable nextjs:app/_oidc-provider/cors.ts#corsHeaders nextjs:app/_oidc-provider/cors.ts#corsPolicyOf nextjs:app/_oidc-provider/cors.ts#resolveCorsOrigin nextjs:app/_oidc-provider/endpoints/serve.ts#answer nextjs:app/_oidc-provider/endpoints/serve.ts#handlerFor nextjs:app/_oidc-provider/endpoints/serve.ts#serveRoute nextjs:app/_oidc-provider/endpoints/serve.ts#signingKeysUnavailable -->

CORS、405、署名鍵を使えないときの 503 を、フレームワークのミドルウェアではなく OP が返す。
以前は、Hono では `cors.ts` のミドルウェアと `app.all()` が、Next.js では `route.ts` がそれぞれ `http.ts` の関数で返していた。
二つのツリーに同じ内容で置いたので、フレームワークを替えても応答は変わらない。
ハンドラーと `inputOf()` が投げたエラーは捕まえない。エラーの記録と応答は、アプリのエラーハンドラーに任せる。

## handleDiscoveryRequest、toResponse、handleJwksRequest、handleTokenRequest、handleUserInfoRequest、handleBackchannelAuthenticationRequest、handleDeviceAuthorizationRequest、handleRegistrationRequest、routesOf、handleIntrospectionRequest、handleAuthorizationServerMetadataRequest、handlePushedAuthorizationRequest、handleRevocationRequest <!-- hono:oidc-provider/endpoints/discovery/pipeline.ts#handleDiscoveryRequest hono:oidc-provider/endpoints/handler.ts#toResponse hono:oidc-provider/endpoints/jwks/pipeline.ts#handleJwksRequest hono:oidc-provider/endpoints/token/pipeline.ts#handleTokenRequest hono:oidc-provider/endpoints/userinfo/pipeline.ts#handleUserInfoRequest hono:oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline.ts#handleBackchannelAuthenticationRequest hono:oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline.ts#handleDeviceAuthorizationRequest hono:oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts#handleRegistrationRequest hono:oidc-provider/features/feature.ts#routesOf hono:oidc-provider/features/introspection/endpoints/introspection/pipeline.ts#handleIntrospectionRequest hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#handleAuthorizationServerMetadataRequest hono:oidc-provider/features/par/endpoints/par/pipeline.ts#handlePushedAuthorizationRequest hono:oidc-provider/features/revocation/endpoints/revocation/pipeline.ts#handleRevocationRequest -->

エンドポイントが、Hono のルーターの代わりに、パス、HTTP メソッドごとのハンドラー、CORS の種類を持つルートを export する形にした。
ハンドラーは `c` ではなく `{ request, deps, edge }` を受け取り、`ProviderResponse` を返す。
`toResponse()` は、ステップが返すレスポンスの記述を `ProviderResponse` にする。`c.json()` の代わりである。
ステップの並びと、ステップに渡す値は変えていない。

## renderCibaCompletedPage、renderCibaLoginPage、renderCibaPendingRequestsPage、cibaViews、renderDeviceApprovalPage、renderDeviceCompletedPage、renderDeviceLoginPage、renderDeviceVerificationPage、renderInvalidUserCode、deviceViews、renderLogoutCompletedPage、renderLogoutConfirmationPage、renderLogoutNotificationPage、logoutViews、renderErrorPage、renderConsentPage、loginPageParams、renderLoginMethods、renderLoginPage、googleViews、respondToClient、renderAuthorizationErrorPage <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#renderCibaCompletedPage hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#renderCibaLoginPage hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#renderCibaPendingRequestsPage hono:oidc-provider/features/ciba/views.tsx#cibaViews hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#renderDeviceApprovalPage hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#renderDeviceCompletedPage hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#renderDeviceLoginPage hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#renderDeviceVerificationPage hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#renderInvalidUserCode hono:oidc-provider/features/device-authorization-grant/views.tsx#deviceViews hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#renderLogoutCompletedPage hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#renderLogoutConfirmationPage hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#renderLogoutNotificationPage hono:oidc-provider/features/rp-initiated-logout/views.tsx#logoutViews hono:oidc-provider/pages/errors.tsx#renderErrorPage hono:oidc-provider/endpoints/consent/page.tsx#renderConsentPage hono:oidc-provider/endpoints/login/page.tsx#loginPageParams hono:oidc-provider/endpoints/login/page.tsx#renderLoginMethods hono:oidc-provider/endpoints/login/page.tsx#renderLoginPage hono:oidc-provider/features/google-login/views.tsx#googleViews hono:oidc-provider/pages/authorization-response.tsx#respondToClient hono:oidc-provider/pages/errors.tsx#renderAuthorizationErrorPage -->

画面を描く関数が、`c.get('views')` でビューを読む代わりに、引数の `views` で受け取る。
フレームワークのコンテキストが無くても画面を描けるようにするためである。
描く HTML、ステータスコード、ヘッダーは変えていない。

## decideCiba、respond、showCibaDevice、signInCiba、decideDevice、showDeviceVerification、signInDevice、submitUserCode、approve、endSessionByForm、endSessionByQuery、handleAuthorizationRequest、screenUrl、decideConsent、showConsent、consentScreenUrl、showLogin、signIn、signInWithGoogle <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#decideCiba hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#respond hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#showCibaDevice hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#signInCiba hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#decideDevice hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#respond hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#showDeviceVerification hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#signInDevice hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#submitUserCode hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#approve hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#endSessionByForm hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#endSessionByQuery hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#respond hono:oidc-provider/endpoints/authorize/page.ts#handleAuthorizationRequest hono:oidc-provider/endpoints/authorize/page.ts#respond hono:oidc-provider/endpoints/authorize/page.ts#screenUrl hono:oidc-provider/endpoints/consent/page.tsx#decideConsent hono:oidc-provider/endpoints/consent/page.tsx#showConsent hono:oidc-provider/endpoints/login/page.tsx#consentScreenUrl hono:oidc-provider/endpoints/login/page.tsx#showLogin hono:oidc-provider/endpoints/login/page.tsx#signIn hono:oidc-provider/features/google-login/endpoints/login-google/page.ts#signInWithGoogle -->

画面のルートのハンドラーである。
ルーターに渡していた無名の関数に名前を付け、`c` の代わりに `{ request, deps, edge, views }` を受け取る形にした。
リダイレクト先の URL を設定の `issuer` から作ることと、Cookie の付け方は変えていない。

## handleCheckSessionPage、handleOriginCheck <!-- hono:oidc-provider/features/session-management/endpoints/check-session/page.ts#handleCheckSessionPage hono:oidc-provider/features/session-management/endpoints/check-session/page.ts#handleOriginCheck -->

`c.body()` を、`ProviderResponse` を返す `toResponse()` に替えた。
どのサイトにも埋め込めるように `X-Frame-Options` を付けないことと、`Cache-Control: no-store` を付けることは変えていない。

## handleCheckSessionPage、handleOriginCheck <!-- nextjs:app/_oidc-provider/features/session-management/endpoints/check-session/pages.ts#handleCheckSessionPage nextjs:app/_oidc-provider/features/session-management/endpoints/check-session/pages.ts#handleOriginCheck -->

`route.ts` に書いていた処理を、フレームワークを import しない `pages.ts` に移した。
`X-Frame-Options` を付けないことと、`Cache-Control: no-store` を付けることは変えていない。

テストを変えない理由: 処理を移しただけで、応答は変えていない。`session/check/route.test.ts` と `session/check/origin/route.test.ts` の既存のテストが、同じ期待で確かめている。

## authorizationErrorOutcome、reuseExistingSession <!-- hono:oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome hono:oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession nextjs:app/_oidc-provider/endpoints/authorize/steps/respond-error.ts#authorizationErrorOutcome nextjs:app/_oidc-provider/endpoints/authorize/steps/reuse-session.ts#reuseExistingSession -->

画面のルートを書くファイルの名前が、Hono のツリーでは `page.ts(x)`、Next.js のツリーでは `pages.ts(x)` と違う。
両方のツリーに同じ内容で置くこのファイルのコメントから、その名前を除いた。処理は変えていない。

## deviceUserCodeQueryOf <!-- hono:oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeQueryOf -->

クエリの `user_code` を取り出す処理を、画面のハンドラーから、ほかの値と同じマッパーに移した。

## deviceUserCodeQueryOf <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/request.ts#deviceUserCodeQueryOf -->

クエリの `user_code` を取り出す処理を、`route.ts` からマッパーに移した。

テストを変えない理由: 取り出す値は変えていない。`GET /device` の画面に `user_code` を入れることは、Hono のツリーの同じ内容のファイルのテストが確かめている。

## processAuthorizationRequest <!-- nextjs:app/_oidc-provider/endpoints/authorize/pipeline.ts#processAuthorizationRequest -->

`authorize/route.ts` から、Hono のツリーと同じ内容の `pipeline.ts` に移した。
ステップの並びと、ステップに渡す値は変えていない。

テストを変えない理由: 関数を移しただけで、振る舞いは変えていない。`authorize/route.test.ts` の既存のテストが、同じ期待で `GET` と `POST` を呼んで確かめている。

## decideCiba、showCibaDevice、signInCiba <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#decideCiba nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#showCibaDevice nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#signInCiba -->

`route.ts` に書いていた画面のハンドラーを、フレームワークを import しない `pages.ts` に移した。

テストを変えない理由: ハンドラーを移しただけで、画面、Cookie、ステータスコードは変えていない。CIBA の承認、拒否、Cookie の無いログインを、既存の E2E が同じ期待で確かめている。

## decideDevice、showDeviceVerification、signInDevice、submitUserCode <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#decideDevice nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#showDeviceVerification nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#signInDevice nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#submitUserCode -->

`route.ts` に書いていた画面のハンドラーを、フレームワークを import しない `pages.ts` に移した。

テストを変えない理由: ハンドラーを移しただけで、画面、Cookie、ステータスコードは変えていない。Cookie の無い送信を拒否することを、既存の E2E が同じ期待で確かめている。

## completeGoogleLogin <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/pipeline.ts#completeGoogleLogin -->

`login/google/route.ts` から、Hono のツリーと同じ内容の `pipeline.ts` に移した。

テストを変えない理由: 関数を移しただけで、検証の順と結果は変えていない。Hono のツリーの同じ内容のファイルに、成功と失敗のテストがある。

## approve、endSessionByForm、endSessionByQuery <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages.ts#approve nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages.ts#endSessionByForm nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages.ts#endSessionByQuery -->

`route.ts` に書いていた画面のハンドラーを、フレームワークを import しない `pages.ts` に移した。

テストを変えない理由: ハンドラーを移しただけで、確認画面、`post_logout_redirect_uri` へのリダイレクト、Cookie は変えていない。ログアウトの既存の E2E が同じ期待で確かめている。

## handleAuthorizationRequest、respond、submitConsentDecision、handleDiscoveryRequest、handleJwksRequest、submitLoginForm、handleTokenRequest、handleUserInfoRequest、handleBackchannelAuthenticationRequest、handleDeviceAuthorizationRequest、handleRegistrationRequest、signInWithGoogle、handleIntrospectionRequest、handleAuthorizationServerMetadataRequest、handlePushedAuthorizationRequest、handleRevocationRequest <!-- nextjs:app/_oidc-provider/endpoints/authorize/pages.ts#handleAuthorizationRequest nextjs:app/_oidc-provider/endpoints/authorize/pages.ts#respond nextjs:app/_oidc-provider/endpoints/consent/pages.tsx#submitConsentDecision nextjs:app/_oidc-provider/endpoints/discovery/pipeline.ts#handleDiscoveryRequest nextjs:app/_oidc-provider/endpoints/jwks/pipeline.ts#handleJwksRequest nextjs:app/_oidc-provider/endpoints/login/pages.tsx#submitLoginForm nextjs:app/_oidc-provider/endpoints/token/pipeline.ts#handleTokenRequest nextjs:app/_oidc-provider/endpoints/userinfo/pipeline.ts#handleUserInfoRequest nextjs:app/_oidc-provider/features/ciba/endpoints/backchannel-authentication/pipeline.ts#handleBackchannelAuthenticationRequest nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device-authorization/pipeline.ts#handleDeviceAuthorizationRequest nextjs:app/_oidc-provider/features/dynamic-client-registration/endpoints/register/pipeline.ts#handleRegistrationRequest nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/pages.ts#signInWithGoogle nextjs:app/_oidc-provider/features/introspection/endpoints/introspection/pipeline.ts#handleIntrospectionRequest nextjs:app/_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#handleAuthorizationServerMetadataRequest nextjs:app/_oidc-provider/features/par/endpoints/par/pipeline.ts#handlePushedAuthorizationRequest nextjs:app/_oidc-provider/features/revocation/endpoints/revocation/pipeline.ts#handleRevocationRequest -->

`route.ts` の Route Handler に書いていた処理を、`_oidc-provider/` のハンドラーに移した。
API のエンドポイントの `pipeline.ts` は、Hono のツリーと同じ内容になった。
`route.ts` には、エンドポイントを `routeHandlers()` に渡す行だけが残る。
画面のルートのファイル名を `page.ts(x)` にしないのは、Next.js のエディタのプラグインが、`app/` の下の `page.*` をすべて App Router のページとして検査し、export をエラーとして示すからである。

## renderConsentPage、LoginMethods、renderLoginPage、GoogleSignInButton、renderPage <!-- nextjs:app/_oidc-provider/endpoints/consent/pages.tsx#renderConsentPage nextjs:app/_oidc-provider/endpoints/login/pages.tsx#LoginMethods nextjs:app/_oidc-provider/endpoints/login/pages.tsx#renderLoginPage nextjs:app/_oidc-provider/features/google-login/views.tsx#GoogleSignInButton nextjs:app/_oidc-provider/pages/react-page.tsx#renderPage -->

React の画面が、`next/headers`、`next/navigation`、`next/script` を import しない形にした。
Cookie とクエリは、ほかのエンドポイントと同じ `ProviderRequest` から読む。
`next/script` の `Script` は、フレームワークのファイルが画面に渡す。Google のボタンは、React が画面を引き継いだ後にスクリプトを読み込む必要があり、その方法がフレームワークで違うからである。
`renderPage()` は画面と一緒にステータスコードを返す。Next.js のページはステータスコードを選べないので、503 の画面はこれまでどおり 200 で返る。

## handlePage、handleRequest、inputOf、pageComponent、routeHandlers、toPageRequest <!-- nextjs:app/_oidc-provider/handle.ts#handlePage nextjs:app/_oidc-provider/handle.ts#handleRequest nextjs:app/_oidc-provider/handle.ts#inputOf nextjs:app/_oidc-provider/nextjs.ts#pageComponent nextjs:app/_oidc-provider/nextjs.ts#routeHandlers nextjs:app/_oidc-provider/nextjs.ts#toPageRequest -->

`nextjs.ts` には、リクエストとレスポンスの変換だけを書く。
`handle.ts` は、`provider.ts` の設定でエンドポイントと画面を動かす。Hono のツリーの `Provider.handle()` に当たる。
`toPageRequest()` は、リクエストを引数で受け取らないページのために、`headers()` と `searchParams` から `ProviderRequest` を作る。

## redirectToErrorPage <!-- nextjs:app/_oidc-provider/pages/error-redirect.ts#redirectToErrorPage -->

CORS とレスポンスの関数を書いていた `http.ts` を無くしたので、エラー画面のパスを作る `errorPagePath()` と同じファイルに移した。
