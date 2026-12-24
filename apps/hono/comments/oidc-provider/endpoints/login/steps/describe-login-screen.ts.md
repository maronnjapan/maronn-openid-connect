## describeLoginScreen

ログインフォームに表示する内容を返す。

内容は、トランザクションの `csrf_token` と `login_hint`、認可を求めるクライアントの表示、機能が加えるほかのログイン方法（Google でのログインなど）の表示である（OIDC Core 1.0 §3.1.2.1）。
クライアントの表示は、`clientResolver` で引いたクライアントの `client_name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` で、表示してよい URL だけに絞る（client-display.ts の `resolveClientDisplay()`、OIDC Dynamic Client Registration 1.0 §2 / §9.1）。
ログイン方法はそれぞれ、このトランザクション向けに表示する値を返す（`LoginMethod.describe()`）。
値を描画するのはページであり、このステップはビューを読まない。
設定されていないログイン方法は何も返さないので、表示に含めない。
`prepareLogin()`（GET）と、ログインに失敗したときの `submitLogin()`（POST）の両方が呼ぶ。

@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Dynamic Client Registration 1.0 §2
