---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードで、デバイス認可グラント（`--enable device-authorization-grant`）の検証 UI（`(device-authorization-grant)/device/route.ts`、`device/login/route.ts`、`device/approve/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`POST /device` は `submitDeviceUserCode(deps, browser, submittedUserCode)` を、`POST /device/login` は `submitDeviceLogin(deps, browser, input)` を、`POST /device/approve` は `submitDeviceDecision(deps, browser, input)` を呼ぶ。これらのステップと、ステップの結果の型（`outcome.ts`）、`Cookie` ヘッダーを取り出すマッパー（`request.ts`）は、`_oidc-provider/features/device-authorization-grant/endpoints/device/` に、Hono などの生成コードと同じ内容で置く（import の拡張子だけが違う）。Route Handler は、`provider.ts` の `dependencies()` で依存を受け取り、フォームを読んでステップに渡す。

- ステップの結果は、`device/screens.ts` の `respondToDevice(outcome)` が、入力フォーム、ログインフォーム、承認画面、完了画面、エラーページにし、結果の Cookie を付ける。`invalidUserCodeScreen()`、`loginScreen()`、`approvalScreen()`、`completedScreen()` は export しなくなり、`verificationFailureScreen()` は無くなる。`GET /device` は、今までどおり `verificationScreen()` を返す。
- Hono などの生成コードの `outcome.ts`、`request.ts`、`config.ts` のコメントを、Next.js にも当てはまる書き方にする。

署名鍵を読み込めないとき、検証 UI の 4 つのルート（`GET /device`、`POST /device`、`POST /device/login`、`POST /device/approve`）は、要求を処理する前に（POST はフォームを読む前に）503 の `server_error` で応答するようになる。今までは鍵を読まずに処理していた。Hono などと同じく、鍵を使わない処理（`GET /device` の入力フォームを含む）も止める。ほかの応答（画面、ステータス、`Set-Cookie`）は変わらない。

生成した後で `device/route.ts`、`device/login/route.ts`、`device/approve/route.ts`、`device/screens.ts` を変えていたら、画面の変更は `screens.ts` に、判断の変更は対応するステップに移す。
