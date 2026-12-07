---
'@maronn-openid-connect/cli': patch
---

Hono、Express、Fastify の生成コードで、ログインの後に移る同意画面の URL を返す `consentScreenUrl(deps, transactionId)`（`endpoints/login/page.tsx`）が、リクエストコンテキスト `c` の代わりに依存（`config`）を受け取る。設定は、リクエストコンテキストに一つずつ入れた値（`c.get('config')`）ではなく、`dependenciesOf(c)` が返す依存から読む。`POST /login` と、Google でのログインのコールバック（`/login/google`）は、受け取った依存を渡す。URL は今までどおり設定の `issuer` から作るので、応答は変わらない。生成した後のコードで `consentScreenUrl()` を呼んでいたら、`c` の代わりに `dependenciesOf(c)` を渡す。
