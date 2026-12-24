# CLI で、ステップの間に利用者の関数を差し込めるようにする

CLI が生成する `steps.config.ts` に関数を書くと、その呼び出しが、生成コードの pipeline と画面のファイルに入る。
差し込める位置を増やすために、アプリの側で要る変更だけをここに書く。

## discovery <!-- hono:oidc-provider/endpoints/discovery/pipeline.ts#discovery -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## authorizationServerMetadata <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#authorizationServerMetadata -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## discovery <!-- nextjs:app/_oidc-provider/endpoints/discovery/pipeline.ts#discovery -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## authorizationServerMetadata <!-- nextjs:app/_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#authorizationServerMetadata -->

`steps.config.ts` の関数は Promise を返せるので、差し込んだ関数を待てるように非同期にした。
メタデータの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## respond <!-- hono:oidc-provider/endpoints/authorize/page.ts#respond -->

`/authorize` の pipeline は `EndpointResponse` ではなく `AuthorizationOutcome` を返すので、差し込んだ関数の応答をそのまま返せるように、種類 `response` を足した。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## handleDiscoveryRequest <!-- hono:oidc-provider/endpoints/discovery/pipeline.ts#handleDiscoveryRequest -->

`discovery()` を非同期にしたので、結果を待ってから応答にする。

## handleAuthorizationServerMetadataRequest <!-- hono:oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#handleAuthorizationServerMetadataRequest -->

`authorizationServerMetadata()` を非同期にしたので、結果を待ってから応答にする。

## respond <!-- nextjs:app/_oidc-provider/endpoints/authorize/pages.ts#respond -->

`/authorize` の pipeline は `EndpointResponse` ではなく `AuthorizationOutcome` を返すので、差し込んだ関数の応答をそのまま返せるように、種類 `response` を足した。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## handleDiscoveryRequest <!-- nextjs:app/_oidc-provider/endpoints/discovery/pipeline.ts#handleDiscoveryRequest -->

`discovery()` を非同期にしたので、結果を待ってから応答にする。

## handleAuthorizationServerMetadataRequest <!-- nextjs:app/_oidc-provider/features/oauth-authorization-server-metadata/endpoints/authorization-server-metadata/pipeline.ts#handleAuthorizationServerMetadataRequest -->

`authorizationServerMetadata()` を非同期にしたので、結果を待ってから応答にする。

## prepareConsent <!-- hono:oidc-provider/endpoints/consent/pipeline.ts#prepareConsent -->

同意画面のステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返す形にした。
関数が画面の代わりに応答を返せるように、返す型に `StepAnswer` を足した。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## prepareLogin <!-- hono:oidc-provider/endpoints/login/pipeline.ts#prepareLogin -->

ログイン画面のステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返す形にした。
関数が画面の代わりに応答を返せるように、返す型に `StepAnswer` を足した。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## submitLogin <!-- hono:oidc-provider/endpoints/login/pipeline.ts#submitLogin -->

ステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返し、失敗を数えるステップの後に空行を入れた。
ログインに失敗してフォームを出し直すところにも `describe-login-screen` の印を付け、この位置の関数が、最初の表示と同じように動くようにした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## decideCiba <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#decideCiba -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## showCibaDevice <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#showCibaDevice -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## signInCiba <!-- hono:oidc-provider/features/ciba/endpoints/ciba/page.tsx#signInCiba -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## decideDevice <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#decideDevice -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## signInDevice <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#signInDevice -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## submitUserCode <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#submitUserCode -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## completeGoogleLogin <!-- hono:oidc-provider/features/google-login/endpoints/login-google/pipeline.ts#completeGoogleLogin -->

ステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返す形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## approve <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#approve -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## endSessionByForm <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#endSessionByForm -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## endSessionByQuery <!-- hono:oidc-provider/features/rp-initiated-logout/endpoints/logout/page.tsx#endSessionByQuery -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## handleCheckSessionPage <!-- hono:oidc-provider/features/session-management/endpoints/check-session/page.ts#handleCheckSessionPage -->

`steps.config.ts` の関数を待てるように非同期にし、ステップの結果を変数で受けてから返す形にした。
ページの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## handleOriginCheck <!-- hono:oidc-provider/features/session-management/endpoints/check-session/page.ts#handleOriginCheck -->

ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから返す形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## prepareConsent <!-- nextjs:app/_oidc-provider/endpoints/consent/pipeline.ts#prepareConsent -->

同意画面のステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返す形にした。
関数が画面の代わりに応答を返せるように、返す型に `StepAnswer` を足した。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## prepareLogin <!-- nextjs:app/_oidc-provider/endpoints/login/pipeline.ts#prepareLogin -->

ログイン画面のステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返す形にした。
関数が画面の代わりに応答を返せるように、返す型に `StepAnswer` を足した。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## submitLogin <!-- nextjs:app/_oidc-provider/endpoints/login/pipeline.ts#submitLogin -->

ステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返し、失敗を数えるステップの後に空行を入れた。
ログインに失敗してフォームを出し直すところにも `describe-login-screen` の印を付け、この位置の関数が、最初の表示と同じように動くようにした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## decideCiba <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#decideCiba -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## showCibaDevice <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#showCibaDevice -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## signInCiba <!-- nextjs:app/_oidc-provider/features/ciba/endpoints/ciba/pages.ts#signInCiba -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## decideDevice <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#decideDevice -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## signInDevice <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#signInDevice -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## submitUserCode <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#submitUserCode -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## completeGoogleLogin <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/pipeline.ts#completeGoogleLogin -->

ステップの後にも利用者の関数を差し込めるように、最後のステップの結果を変数で受けてから返す形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## approve <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages.ts#approve -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## endSessionByForm <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages.ts#endSessionByForm -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## endSessionByQuery <!-- nextjs:app/_oidc-provider/features/rp-initiated-logout/endpoints/logout/pages.ts#endSessionByQuery -->

画面の処理でも、ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから画面にする形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## handleCheckSessionPage <!-- nextjs:app/_oidc-provider/features/session-management/endpoints/check-session/pages.ts#handleCheckSessionPage -->

`steps.config.ts` の関数を待てるように非同期にし、ステップの結果を変数で受けてから返す形にした。
ページの中身は変えていない。

テストを変えない理由: 既存のテストは応答を `await` して中身を比べており、同じ期待で通る。

## handleOriginCheck <!-- nextjs:app/_oidc-provider/features/session-management/endpoints/check-session/pages.ts#handleOriginCheck -->

ステップの後に利用者の関数を差し込めるように、ステップの範囲をブロックで示し、結果を変数で受けてから返す形にした。

テストを変えない理由: 処理の順序も結果も変えていない。既存のテストが同じ期待で通る。

## decideConsent <!-- hono:oidc-provider/endpoints/consent/page.tsx#decideConsent -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## showConsent <!-- hono:oidc-provider/endpoints/consent/page.tsx#showConsent -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## showLogin <!-- hono:oidc-provider/endpoints/login/page.tsx#showLogin -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## signIn <!-- hono:oidc-provider/endpoints/login/page.tsx#signIn -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## signInWithGoogle <!-- hono:oidc-provider/features/google-login/endpoints/login-google/page.ts#signInWithGoogle -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## answerConsentPage <!-- nextjs:app/_oidc-provider/endpoints/consent/pages.tsx#answerConsentPage -->

ページから移ってきたブラウザに、`steps.config.ts` の関数の応答を送るルートとして足した。
ページで得た応答は持ち越せないので、同じステップと関数をもう一度動かす。
関数が今度は応答を返さなければ、画面へ戻す。

## renderConsentPage <!-- nextjs:app/_oidc-provider/endpoints/consent/pages.tsx#renderConsentPage -->

Next.js のページは、ステータスもヘッダーも本文も決められない。
`steps.config.ts` の関数が画面の代わりに応答を返したときは、応答を送れるルート `/consent/answer` へ移す。

## submitConsentDecision <!-- nextjs:app/_oidc-provider/endpoints/consent/pages.tsx#submitConsentDecision -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## answerLoginPage <!-- nextjs:app/_oidc-provider/endpoints/login/pages.tsx#answerLoginPage -->

ページから移ってきたブラウザに、`steps.config.ts` の関数の応答を送るルートとして足した。
ページで得た応答は持ち越せないので、同じステップと関数をもう一度動かす。
関数が今度は応答を返さなければ、画面へ戻す。

## renderLoginPage <!-- nextjs:app/_oidc-provider/endpoints/login/pages.tsx#renderLoginPage -->

Next.js のページは、ステータスもヘッダーも本文も決められない。
`steps.config.ts` の関数が画面の代わりに応答を返したときは、応答を送れるルート `/login/answer` へ移す。

## submitLoginForm <!-- nextjs:app/_oidc-provider/endpoints/login/pages.tsx#submitLoginForm -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## signInWithGoogle <!-- nextjs:app/_oidc-provider/features/google-login/endpoints/login-google/pages.ts#signInWithGoogle -->

`steps.config.ts` の関数が応答を返したとき（種類 `response`）は、画面やリダイレクトの代わりに、その応答をそのまま送る。
このリポジトリのアプリにはこの種類を返すステップが無く、CLI が関数の呼び出しを生成したときだけ使われる。

## pageComponent <!-- nextjs:app/_oidc-provider/nextjs.ts#pageComponent -->

ページが移す先を返したとき（307）は、Next.js の `redirect()` を呼ぶ。

## isPageRedirect <!-- nextjs:app/_oidc-provider/pages/react-page.tsx#isPageRedirect -->

ページの結果が画面か移す先かを見分けるために足した。

## pageUrl <!-- nextjs:app/_oidc-provider/pages/react-page.tsx#pageUrl -->

ページとその応答を送るルートの間を、クエリを保って行き来するための URL を作る。
URL はリクエストではなく設定の `issuer` から作る（RFC 9700 §2.1）。

## redirectFromPage <!-- nextjs:app/_oidc-provider/pages/react-page.tsx#redirectFromPage -->

画面の代わりに、応答を送るルートへ移すことを表す値を作る。

## renderPage <!-- nextjs:app/_oidc-provider/pages/react-page.tsx#renderPage -->

ページの結果に、移す先（`PageRedirect`）を足した。画面ではなく移す先を受け取ったときは 307 を返す。

## prepareDeviceUserCodeForm <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/steps/prepare-user-code-form.ts#prepareDeviceUserCodeForm -->

`GET /device` の後にも利用者の関数を差し込めるように、入力フォームを用意する処理をステップにした。
クエリの `user_code` を結果に入れるだけで、何も調べず、何も書き換えない。

## showDeviceVerification <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#showDeviceVerification -->

入力フォームを直接作っていたのを、ステップ `prepare-user-code-form` の結果を `respond()` で画面にする形にした。
応答は変わらない。

テストを変えない理由: `GET /device` の応答は変えていない。`page.test.tsx` の、入力フォームに `user_code` が入ることを確かめるテストが、同じ期待で通る。

## respond <!-- hono:oidc-provider/features/device-authorization-grant/endpoints/device/page.tsx#respond -->

ステップ `prepare-user-code-form` の結果（`code_entry`）を、ユーザーコードの入力フォームにする。

テストを変えない理由: `GET /device` の応答は変えていない。`page.test.tsx` の、入力フォームに `user_code` が入ることを確かめるテストが、同じ期待で通る。

## toResponse <!-- hono:oidc-provider/endpoints/handler.ts#toResponse -->

利用者の関数の応答に `Set-Cookie` があるとき、アプリのミドルウェアが付けた Cookie が Hono で消えないように、ヘッダーではなく `cookies` に入れる。

## prepareDeviceUserCodeForm <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/steps/prepare-user-code-form.ts#prepareDeviceUserCodeForm -->

`GET /device` の後にも利用者の関数を差し込めるように、入力フォームを用意する処理をステップにした。
クエリの `user_code` を結果に入れるだけで、何も調べず、何も書き換えない。

## showDeviceVerification <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages.ts#showDeviceVerification -->

入力フォームを直接作っていたのを、ステップ `prepare-user-code-form` の結果を `respond()` で画面にする形にした。
応答は変わらない。

## respond <!-- nextjs:app/_oidc-provider/features/device-authorization-grant/endpoints/device/screens.ts#respond -->

ステップ `prepare-user-code-form` の結果（`code_entry`）を、ユーザーコードの入力フォームにする。

## toResponse <!-- nextjs:app/_oidc-provider/endpoints/handler.ts#toResponse -->

利用者の関数の応答に `Set-Cookie` があるとき、アプリのミドルウェアが付けた Cookie が Hono で消えないように、ヘッダーではなく `cookies` に入れる。
