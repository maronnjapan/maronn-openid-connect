## verifyIdTokenHint

`id_token_hint` を検証し、そのサブジェクトを返す。

署名、`iss`、`aud`、`exp`、`iat` を、OP 自身の JWK Set（`idTokenHintJwks()`。`jwksProvider` があればその鍵、なければ ID トークンの署名鍵）で検証する。
`id_token_hint` が無ければ、`verifiedHintSubject` を `undefined` にして返す。

検証に失敗すれば、トランザクションを削除し、`login_required` のエラーの認可レスポンスを返す。
失敗の例外が `IdTokenHintError` ならその `error` をエラーコードに使うが、今の `IdTokenHintError` の `error` は常に `login_required` である。

`id_token_hint` についての規定（「ID トークンが示すエンドユーザーがログインしていれば…そうでなければエラーを返すべき（SHOULD）」）は、`prompt` を条件にしていない。
そのため、`prompt` の値によらず（無し、`login`、`consent`、`select_account`、`none`）検証する。
検証したサブジェクトは `prompt=none` の確認と SSO の両方で使うので、検証していない `id_token_hint` がセッションの判断に使われることはない。

@spec OIDC Core 1.0 §3.1.2.1
