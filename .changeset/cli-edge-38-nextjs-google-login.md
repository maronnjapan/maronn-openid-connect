---
'@maronn-openid-connect/cli': patch
---

Next.js の生成コードで、Google でのログイン（`--enable google-login`）のコールバック（`(google-login)/login/google/route.ts`、`POST /login/google`）を、Hono、Express、Fastify の生成コードと同じステップ関数で動かす。`route.ts` の `completeGoogleLogin(deps, googleLogin, request)` のブロックは、それらのパイプラインと同じ marker を同じ順に並べ、`verify-google-callback`、`load-transaction`、`discard-session-for-fresh-login`、`establish-session`、`hand-off-to-consent` のステップを呼ぶ。これらのステップと、`Cookie` ヘッダーとフォームの値の型（`outcome.ts`）、`Cookie` ヘッダーを取り出すマッパー（`request.ts`）は、`_oidc-provider/features/google-login/endpoints/login-google/` に、Hono などの生成コードと同じ内容で置く（import の拡張子だけが違う）。後ろの 4 つのステップは、ログインのステップ（`_oidc-provider/endpoints/login/steps/`）の関数をそのまま使う。Route Handler は、`provider.ts` の `dependencies()` で依存を受け取り、フォームの `credential` と `g_csrf_token` を同じディレクトリの `request.ts` の `googleCallbackSubmissionOf()` で取り出してステップに渡す。ステップの並びは同じディレクトリの `endpoint.ts` にある。

- OP のセッションは、`cookies()` で始める代わりにステップが確立し、Route Handler はステップが返す OP のセッションの Cookie を `Set-Cookie` で付けて、今までどおり同意画面へ 302 でリダイレクトする。Cookie の属性（`HttpOnly`、`Secure`、`SameSite=Lax`、`Path=/`）は今までと同じで、`Set-Cookie` の書き方（属性の順序と `SameSite` の値の大文字と小文字）だけが変わる。
- `prompt=login` などで破棄する既存のセッションは、ログインフォームの送信先と同じく、`Cookie` ヘッダーの最初の `session_id` の値をそのまま（デコードせずに）ID として読む。今までは Next.js の `cookies()` で読んでいたので、`session_id` を重ねて送ったときと、パーセントエンコードした値を送ったときだけ、破棄するセッションが今までと違いうる。
- `app/login/session.ts`（`startSession()`）は、google-login を有効にしていない生成コードも含めて、生成しなくなる。使っていたのは `/login/google` の Route Handler だけである。

署名鍵を読み込めないとき、`POST /login/google` はフォームを読む前に 503 の `server_error` で応答するようになる（今までは鍵を読まずに処理していた）。Hono などと同じく、`config.googleLogin` が未設定のときも 404 より先にこの 503 を返す。ほかの応答（未設定のときの 404、エラーページへの 303、同意画面への 302）は変わらない。

生成した後で `(google-login)/login/google/route.ts` や `login/session.ts` を変えていたら、その変更を対応するステップに移す。
