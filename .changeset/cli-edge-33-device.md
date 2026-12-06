---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、デバイス認可グラント（`--enable device-authorization-grant`）の検証 UI（`/device`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取る。`submitDeviceUserCode(deps, browser, submittedUserCode)` は、依存（`deviceAuthorizationStore`、`browserSessionStore`）と、ブラウザが送った `Cookie` ヘッダー、フォームの `user_code` を受け取る。`submitDeviceLogin(deps, browser, input)` は、依存（`deviceAuthorizationStore`、`browserSessionStore`、`userStore`）と、`Cookie` ヘッダー、ログインフォームの値を受け取る。`submitDeviceDecision(deps, browser, input)` は、依存（`deviceAuthorizationStore`、`browserSessionStore`、`consentResolver`）と、`Cookie` ヘッダー、承認フォームの値を受け取る。

- `page.tsx` は、`dependenciesOf(c)` と、マッパー（`features/device-authorization-grant/endpoints/device/request.ts`）の `deviceCookiesOf()` が `c.req.raw` から取り出した `Cookie` ヘッダーを渡す。フォームは、今までどおり `page.tsx` がルーターのボディの解析で読む。
- `Cookie` ヘッダーの型（`DeviceCookieInput`）は、結果の型（`DeviceOutcome`）と同じ `outcome.ts` にある。

応答（ステータス、画面、`Set-Cookie`）は変わらない。`page.tsx` やこれらのステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
