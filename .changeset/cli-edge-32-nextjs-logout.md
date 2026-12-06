---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードで、RP-Initiated Logout（`--enable rp-initiated-logout`）の `/logout`（`(rp-initiated-logout)/logout/route.ts`）と `/logout/approve`（`(rp-initiated-logout)/logout/approve/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`GET` と `POST` の `/logout` は `processEndSessionRequest(deps, parameters, browser)` を、`POST /logout/approve` は `approveLogout(deps, browser, csrfToken)` を呼ぶ。これらのステップと、ステップの結果の型（`outcome.ts`）、`GET /logout` のクエリのパラメータと `Cookie` ヘッダーを取り出すマッパー（`request.ts`）は、`_oidc-provider/features/rp-initiated-logout/endpoints/logout/` に、Hono などの生成コードと同じ内容で置く（import の拡張子だけが違う）。Route Handler は、`provider.ts` の `dependencies()` で依存を受け取り、POST のフォームを読んでステップに渡す。

- ステップの結果は、`logout/screens.ts` の `respondToLogout(outcome)` が、確認画面、完了画面、RP へのリダイレクト、エラーページにし、結果の Cookie を付ける。`confirmationScreen()` と `completedScreen()` は export しなくなる。
- `route.ts` にあった `endSession()` は無くなる。

署名鍵を読み込めないとき、`/logout` と `/logout/approve` は、要求を処理する前に（POST はフォームを読む前に）503 の `server_error` で応答するようになる。今までは、`id_token_hint` を検証するときだけ鍵を読み、読めなければ例外を投げていた（ヒントの無い要求と `/logout/approve` は鍵を読まずに続けていた）。Hono などと同じく、鍵を使わない処理も止める。ほかの応答（確認画面、完了画面、RP へのリダイレクト、400 のエラーページ、`Set-Cookie`）は変わらない。

生成した後で `logout/route.ts`、`logout/approve/route.ts`、`logout/screens.ts` を変えていたら、画面の変更は `screens.ts` に、判断の変更は対応するステップに移す。
