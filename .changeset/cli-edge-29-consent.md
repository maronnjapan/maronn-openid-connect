---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、同意画面（`/consent`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取る。`pipeline.ts` の `prepareConsent(deps, request)`（GET）と `submitConsent(deps, request, input)`（POST）は依存と Web 標準の `Request` を受け取り、`page.tsx` は `dependenciesOf(c)` と `c.req.raw`、読んだフォームの値（`ConsentSubmission`）を渡す。フォームは今までどおり `page.tsx` がルーターのボディの解析で読む。

- リクエストの値は、マッパー（`endpoints/consent/request.ts`）が `Request` から取り出す。`transactionReferenceOf()` はトランザクションの Cookie と URL の `transaction_id`、`formPostOriginOf()` は `Origin` と `Sec-Fetch-Site` を取り出す。
- `loadTransaction(deps, reference, submittedTransactionIds)` は、URL の `transaction_id` を、取り出した値の一覧で受け取る。一つだけで空でないときに限って照合に使う規則は、core の `getTransactionIdFromUrl()` と同じである。
- `rejectCrossOriginFormPost(deps, input)`、`describeConsentScreen(deps, …)`、`denyAuthorizationRequest(deps, …)`、`requireAuthenticatedSubject(deps, …)`、`issueConsentedAuthorizationCode(deps, …)`、`recordConsentDecision(deps, …)`、`buildConsentRedirect(deps, …)` は、使う依存（`config`、`transactionStore`、`authSessionStore`、`authCodeStore`、`clientResolver`、`consentResolver`）を受け取る。
- ステップが返すエラー（`ConsentError`）は、エラーコード（`code`）を持つ。core の `AuthTransactionError` のコード（`invalid_transaction_binding`、`transaction_not_found`、`invalid_csrf_token` など）か、別オリジンから送られたフォームの `cross_origin_request` である。エラー画面は、今までどおり `error` の説明を表示する。
- 保存したトランザクションからレスポンスモードを戻す `restoreResponseMode(deps, transaction)` と、機能が `authorize.responseModes` に足すレスポンスモードの `restore(deps, input)`（`endpoints/authorize/response-mode.ts` の `AuthorizationResponseModeHandler`）は、依存を受け取る。jarm の機能の `selectJarmSigningKey(deps)` は、RS256 の鍵を依存の `signingKeys` から選ぶ。
- implicit-flow と hybrid-flow の機能が同意画面で動かすブロック（`issueImplicitConsentResponse(deps, input)`、`issueHybridConsentResponse(deps, input)`）と、トークンを発行する関数（`issueImplicitTokens()`、`selectImplicitSigningKeys()`、`resolveImplicitAcrAmr()`、`issueImplicitAccessToken()`、`issueHybridTokens()`、`issueHybridIdToken()`）は、使う依存を受け取る。`/authorize` がこれらの機能で応答するとき（`response-type.ts`）は、`dependenciesOf(c)` で依存を取り出して呼ぶ。

応答（ステータス、画面、`Set-Cookie`、リダイレクト先、`form_post` のフォーム）は変わらない。独自のレスポンスモードを `authorize.responseModes` に足している場合は、`restore(c, input)` を `restore(deps, input)` に変え、リクエストコンテキストから読んでいた値を依存から読む。`pipeline.ts` や同意のステップ、これらの機能の関数に手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
