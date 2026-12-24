## signInWithGoogle

Google が送った ID トークンでログインし、同意画面へリダイレクトする（`POST /login/google`）。

`completeGoogleLogin()` の結果が `authenticated` なら、OP のセッションの Cookie を付けて `/consent` へ 302 でリダイレクトする。
検証（CSRF の Cookie、ID トークン、`nonce`、設定したときは `hd` と `email_verified`）に失敗したときと、トランザクションがないか期限切れのときは、OP のエラー画面へ 303 でリダイレクトする。
`config.googleLogin` が設定されていなければ、Google でのログインは始まらないので、このコールバックはないものとして 404 で応答する。
URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
