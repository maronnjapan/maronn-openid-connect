## completePromptNoneRequest

画面なしでセッションと同意を確かめ、セッションを返す。

リクエストの `prompt` に `none` が無ければ、何もせずに `undefined` を返す（パイプラインは SSO とログイン画面へ進む）。

`prompt=none` のリクエストには、ログイン画面も同意画面も出せない。
そのため、次のどれかに当たると、トランザクションを削除し、エラーの認可レスポンスを返す。
- `login_required`: 有効なセッションが無い、`id_token_hint` のエンドユーザーがセッションと違う、またはセッションが `max_age` より古い。
- `consent_required`: 要求されたスコープに同意していない。
- `server_error`: 確認の途中で、それ以外の例外が起きた。

セッションは、リクエストから取り出した値 `sessionRequest` をセッションリゾルバに渡して探す。
同意を照会する前に、`transaction.scope` を、このエンドユーザーに許すスコープだけに絞る。
どれにも当たらなければ、認可コードを発行するためのセッションを返す。

@spec OIDC Core 1.0 §3.1.2.1

[^1]: `prompt=none` の確認では、core の独立した関数を、セッション、`id_token_hint`、同意の順に呼ぶ。`id_token_hint` を同意より前に確かめるのは、別のエンドユーザーの同意を照会しないためである。確認を一つ外すにはその呼び出しを消し、独自の処理を足すには呼び出しの間に差し込む。どの関数も、失敗すると `AuthorizationError`（`login_required` か `consent_required`）を投げる。有効なセッションを取得し、無ければ `login_required` を投げる。`prompt=none` ではログイン画面を出せないためである（OIDC Core 1.0 §3.1.2.1）。
[^2]: `id_token_hint` のサブジェクトがセッションのサブジェクトと違えば、`login_required` を投げる。`verifiedHintSubject` は、`prompt` によらない前のステップで検証済みなので、ここでは一致だけを確かめる。同意の照会は `session.subject` をキーにするので、この確認を同意の確認より前に置く。一致しないまま進むと、別のユーザーの同意を照会してしまう。
[^3]: 同意を照会する前に、スコープのポリシーで `transaction.scope` を、このエンドユーザーに許すスコープだけに絞る。このエンドユーザーが決して得られないスコープまで含めて照会すると、いつまでも `consent_required` になる（OIDC Core 1.0 §3.1.2.1）。ユーザーごとの絞り込みは、`scopes.ts` の `resolveGrantableScopes()` に書く。
[^4]: 要求されたスコープに同意していなければ、`consent_required` を投げる。`prompt=none` では同意画面を出せないためである（OIDC Core 1.0 §3.1.2.1）。
[^5]: セッションが `max_age` より古ければ、トランザクションを削除し、`login_required` のエラーの認可レスポンスを返す。認証し直すには画面が要るので、`prompt=none` では行えない（OIDC Core 1.0 §3.1.2.1）。
