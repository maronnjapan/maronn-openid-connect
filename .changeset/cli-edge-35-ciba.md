---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、CIBA（`--enable ciba`）の認証デバイス UI（`/ciba`）のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取る。`prepareCibaDevice(deps, browser)` は、依存（`browserSessionStore`、`cibaLoginTransactionStore`、`cibaAuthenticationRequestStore`）と、ブラウザが送った `Cookie` ヘッダーを受け取る。`submitCibaLogin(deps, browser, input)` は、依存（`browserSessionStore`、`cibaLoginTransactionStore`、`userStore`、`cibaAuthenticationRequestStore`）と、`Cookie` ヘッダー、ログインフォームの値を受け取る。`submitCibaDecision(deps, browser, input)` は、依存（`browserSessionStore`、`cibaAuthenticationRequestStore`、`consentResolver`）と、`Cookie` ヘッダー、承認フォームの値を受け取る。保留中の一覧を作る `listPendingRequests(deps, subject)`（`outcome.ts`）も、`c` の代わりに `cibaAuthenticationRequestStore` を受け取る。

- `page.tsx` は、`dependenciesOf(c)` と、マッパー（`features/ciba/endpoints/ciba/request.ts`）の `cibaCookiesOf()` が `c.req.raw` から取り出した `Cookie` ヘッダーを渡す。フォームは、今までどおり `page.tsx` がルーターのボディの解析で読む。
- `Cookie` ヘッダーの型（`CibaCookieInput`）は、結果の型（`CibaOutcome`）と同じ `outcome.ts` にある。

応答（ステータス、画面、`Set-Cookie`）は変わらない。`page.tsx` やこれらのステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
