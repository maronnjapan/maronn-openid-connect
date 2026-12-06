---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードのログイン画面（`app/login/page.tsx`）と、ログインフォームの送信先（`app/login/submit/route.ts`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`route.ts` の `submitLogin(deps, request)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`_oidc-provider/endpoints/login/steps/` のステップを呼ぶ。ページは、同じ `load-transaction` と `describe-login-screen` のステップで、表示するトランザクションと内容を決める。これらのステップと、同じフォルダの `login-method.ts`、`screen.ts`、`request.ts` は、Hono などの生成コードと同じ内容である（import の拡張子だけが違う）。ページの `headers()` と `searchParams`、フォームの値は、`app/login/request.ts` がステップの入力にする。ページと `POST` は `provider.ts` の `dependencies()` で依存を受け取る。`endpoint.ts` のステップの並びも、ステップの `meta` と同じ値を読み書きする形になる。

- ステップが返すエラー（`LoginError`）は、エラーコード（`code`）を持つ。Next.js はそのコードで OP のエラーページ（`/oidc-error`）へリダイレクトする。Hono、Express、Fastify のエラー画面は、今までどおり `error` の説明を表示する。
- 機能がログイン画面に足すログイン方法（`_oidc-provider/features/feature.ts` の `loginMethods`）は、Hono などと同じく、表示内容を返す `describe(deps, input)` と、それを描く `render(view)` に分かれる（`FeatureLoginMethod`）。ページは、同じ `id` の方法の `render()` の結果を、パスワードのフォームの下に描く。型を置いていた `app/login/login-method.ts` は生成しなくなる。
- google-login の機能の `buildGoogleSignIn(deps, transactionId, transaction)` は、`_oidc-provider/features/google-login/login-method.tsx` から、Hono などと同じ内容の `sign-in.ts` に移り、設定と nonce のストアを依存から読む。nonce のストア、ID トークンの検証器（`googleIdTokenVerifier`）、Google アカウントの解決（`googleAccountResolver`）は、機能の `context` のフック（`feature.ts`）が依存に入れ、ログイン画面と `/login/google` の Route Handler がそれを使う。`(google-login)/login/google/route.ts` は、検証器と解決を自分の定数に持たなくなる。
- `app/login/session.ts` の `startSession()` は、`/login/google` の Route Handler だけが使う。ログインフォームの送信先は、ステップ（`discard-session-for-fresh-login`、`establish-session`）でセッションを確立し、ステップが返す OP のセッションの Cookie（今までと同じ属性）を付けて、同意画面へ 303 でリダイレクトする。

署名鍵を読み込めないとき、ログイン画面はトランザクションを読む前にエラー画面（`server_error`）を描き、ログインフォームの送信先はフォームを読む前に 503 の `server_error` で応答するようになる（今までは鍵を読まずに続けていた）。Hono などと同じく、鍵を使わない処理も止める。トランザクションの Cookie が無いフォームの送信でエラーページに出す説明は、Hono などと同じ「No authorization request is in progress in this browser. Start again from the application.」になる（エラーコードは今までどおり `invalid_transaction_binding`）。ほかの応答（ページの 404、エラーページへの 303、ログインに失敗したときのフォームへの 303 と残りの回数、同意画面への 303）は変わらない。

生成した後で `login/page.tsx` や `login/submit/route.ts` を変えていたら、同じ変更を対応するステップに移す。独自のログイン方法を `loginMethods` に足している場合は、`render(input)` を、表示内容を返す `describe(deps, input)` と、それを描く `render(view)` に分ける。`/login/google` の `route.ts` で `googleAccountResolver` や `googleIdTokenVerifier` を書き換えていた場合は、`feature.ts` の `context` に移す。
