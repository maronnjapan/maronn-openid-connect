---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、Google でのログイン（`--enable google-login`）のコールバック（`POST /login/google`）が、リクエストコンテキスト `c` の代わりに依存と、リクエストから取り出した値を受け取る。`completeGoogleLogin(deps, googleLogin, request, submission)` は、依存（`ProviderDependencies`）、設定（`config.googleLogin`）、`Request`、フォームの値（`credential` と `g_csrf_token`）を受け取る。検証のステップ `verifyGoogleLoginCallback(deps, googleLogin, browser, submission)` は、依存（`googleLoginNonceStore`、`googleIdTokenVerifier`、`googleAccountResolver`）と設定、ブラウザが送った `Cookie` ヘッダー、フォームの値を受け取り、ボディを自分では読まない。

- `page.ts` は、`config.googleLogin` が未設定なら、今までどおりフォームを読まずに 404 のエラーページを返す。この確認は `completeGoogleLogin()` から `page.ts` に移り、結果の型（`GoogleLoginOutcome`）から `not_configured` が無くなる。設定されていれば、`page.ts` がルーターのボディの解析でフォームを読み、`dependenciesOf(c)`、`config.googleLogin`、`c.req.raw`、フォームの値を渡す。値が文字列でない（ファイルのパートなど）ときは、今までどおり無いものとして扱う。
- `Cookie` ヘッダーはマッパー（`features/google-login/endpoints/login-google/request.ts`）の `googleCallbackCookiesOf()` が取り出す。`Cookie` ヘッダーとフォームの値の型（`GoogleCallbackCookieInput`、`GoogleCallbackSubmission`）は、結果の型と同じ `outcome.ts` にある。

応答（ステータス、画面、リダイレクト、`Set-Cookie`）は変わらない。`page.ts`、`pipeline.ts`、検証のステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
