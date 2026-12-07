---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードで、CIBA（`--enable ciba`）の認証デバイス UI（`(ciba)/ciba/route.ts`、`ciba/login/route.ts`、`ciba/approve/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`GET /ciba` は `prepareCibaDevice(deps, browser)` を、`POST /ciba/login` は `submitCibaLogin(deps, browser, input)` を、`POST /ciba/approve` は `submitCibaDecision(deps, browser, input)` を呼ぶ。これらのステップと、ステップの結果の型と保留中の一覧を作る `listPendingRequests()`（`outcome.ts`）、`Cookie` ヘッダーを取り出すマッパー（`request.ts`）は、`_oidc-provider/features/ciba/endpoints/ciba/` に、Hono などの生成コードと同じ内容で置く（import の拡張子だけが違う）。Route Handler は、`provider.ts` の `dependencies()` で依存を受け取り、フォームを読んでステップに渡す。

- ステップの結果は、`ciba/screens.ts` の `respondToCiba(outcome)` が、ログインフォーム、保留中の一覧、完了画面、エラーページにし、結果の Cookie を付ける。`loginScreen()`、`pendingRequestsScreen()`、`completedScreen()` は export しなくなり、`verificationFailureScreen()` と `remainingSeconds()` は無くなる（共有の `outcome.ts` の `verificationFailure()` と `remainingSeconds()` が代わる）。
- `pendingRequestsScreen()` はストアを読まなくなり、ステップが作った一覧（`CibaPendingRequest`。許可できるスコープ、残りの秒数、作り直した `csrf_token` を持つ）を受け取って描く。
- Hono などの生成コードの `outcome.ts`、`request.ts`、`config.ts` のコメントを、Next.js にも当てはまる書き方にする。

署名鍵を読み込めないとき、認証デバイス UI の 3 つのルート（`GET /ciba`、`POST /ciba/login`、`POST /ciba/approve`）は、要求を処理する前に（POST はフォームを読む前に）503 の `server_error` で応答するようになる。今までは鍵を読まずに処理していた。Hono などと同じく、鍵を使わない処理（`GET /ciba` のログインフォームと一覧を含む）も止める。ほかの応答（画面、ステータス、`Set-Cookie`）は変わらない。

生成した後で `ciba/route.ts`、`ciba/login/route.ts`、`ciba/approve/route.ts`、`ciba/screens.ts` を変えていたら、画面の変更は `screens.ts` に、判断の変更は対応するステップに移す。
