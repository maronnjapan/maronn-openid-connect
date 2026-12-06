---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、RP-Initiated Logout（`--enable rp-initiated-logout`）の `/logout` のステップが、リクエストコンテキスト `c` の代わりに依存（`ProviderDependencies` から使う分だけ）と、リクエストから取り出した値を受け取る。`processEndSessionRequest(deps, parameters, browser)` は、依存（`config`、`browserSessionStore`、`jwksProvider`、`idTokenSigningKeys`）と、end_session リクエストのパラメータ、ブラウザが送った `Cookie` ヘッダーを受け取る。`approveLogout(deps, browser, csrfToken)` は、依存（`browserSessionStore`）と、`Cookie` ヘッダー、フォームの `csrf_token` を受け取る。

- `page.tsx` は、`dependenciesOf(c)` と、マッパー（`features/rp-initiated-logout/endpoints/logout/request.ts`）が `c.req.raw` から取り出した値を渡す。`endSessionParametersOf()` は `GET /logout` のクエリのパラメータを、`logoutCookiesOf()` は `Cookie` ヘッダーを取り出す。`POST /logout` と `POST /logout/approve` のフォームは、今までどおり `page.tsx` がルーターのボディの解析で読む。
- `Cookie` ヘッダーの型（`LogoutCookieInput`）は、結果の型（`LogoutOutcome`）と同じ `outcome.ts` にある。

応答（ステータス、画面、`Set-Cookie`、リダイレクト先）は変わらない。`page.tsx` やこれらのステップに手を加えている場合は、生成し直したあと、その変更を新しい形へ移す。
