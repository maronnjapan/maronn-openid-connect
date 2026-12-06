---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、ログイン画面（`/login`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取る。`pipeline.ts` の `prepareLogin(deps, request)`（GET）と `submitLogin(deps, request, input)`（POST）は依存と Web 標準の `Request` を受け取り、`page.tsx` は `dependenciesOf(c)` と `c.req.raw`、読んだフォームの値（`LoginSubmission`）を渡す。フォームは今までどおり `page.tsx` がルーターのボディの解析で読む。

- リクエストの値は、マッパー（`endpoints/login/request.ts`）が `Request` から取り出す。`transactionReferenceOf()` はトランザクションの Cookie と URL の `transaction_id`、`formPostOriginOf()` は `Origin` と `Sec-Fetch-Site`、`sessionCookieOf()` は OP のセッションの Cookie を取り出す。
- `loadTransaction(deps, reference, submittedTransactionIds)` は、URL の `transaction_id` を、取り出した値の一覧で受け取る。一つだけで空でないときに限って照合に使う規則は、core の `getTransactionIdFromUrl()` と同じである。
- `rejectCrossOriginFormPost(deps, input)`、`authenticateEndUser(deps, …)`、`recordLoginFailure(deps, …)`、`discardSessionForFreshLogin(deps, …, session)`、`establishBrowserSession(deps, …)`、`handOffToConsent(deps, …)`、`loadTransactionById(deps, …)` は、使う依存（`config`、`userStore`、`transactionStore`、`authSessionStore`、`browserSessionStore`）を受け取る。
- 機能がログイン画面に足すログイン方法（`features/feature.ts` の `loginMethods`）は、表示内容を返す `describe(deps, input)` と、それを描画する `render(c, view)` に分かれる（`FeatureLoginMethod`）。`describeLoginScreen(deps, …)` は各方法の表示内容を `id` とともに返し（`LoginScreen` の `loginMethods`）、`page.tsx` が同じ `id` の方法の `render()` で描画してビューに渡す。ビューの `loginMethods`（描画済みの表示）は変わらない。
- google-login の機能の `buildGoogleSignIn(deps, transactionId, transaction)` は、`features/google-login/login-method.tsx` から `features/google-login/sign-in.ts` に移り、設定と `nonce` のストアを依存から読む。`login-method.tsx` の `googleLoginMethod` は、`describe()` でその結果を返し、`render()` で `googleSignInButton` のビューを描く。Google でのログインのコールバック（`/login/google`）は、ログインと同じステップを新しい形で呼ぶ。

応答（ステータス、画面、`Set-Cookie`、リダイレクト先）は変わらない。独自のログイン方法を `loginMethods` に足している場合は、`render(c, input)` を、表示内容を返す `describe(deps, input)` と、それを描く `render(c, view)` に分ける。`pipeline.ts` やログインのステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
