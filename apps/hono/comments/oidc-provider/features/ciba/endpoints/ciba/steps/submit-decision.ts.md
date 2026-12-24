## submitCibaDecision

承認か拒否をリクエストに記録し、完了の結果を返す。

`POST /ciba/approve` の処理である。
ストアと同意のリゾルバは依存（`deps`）から、`Cookie` ヘッダーの値とフォームのフィールドは `input`（`request.ts` の `cibaDecisionSubmissionOf()`）から受け取る。
認証リクエストの承認と拒否を決めるステップなので、リクエストの宛先と同じユーザーの OP のセッションと、セッションがあるときにだけ一覧で渡すリクエストごとの `csrf_token` の両方を求める。
OP のセッションがなければ `session_required`、`decision` が `approve` でも `deny` でもなければ `invalid_decision` の結果を返す。
リクエストが見つからない、期限切れ、決定済み、別のユーザー宛て、`csrf_token` が一致しない、のどれかに当たると、`error`（403）の結果を返す。

承認では、リクエストを `approved` にしてセッションの `auth_time` と新しいグラント ID を記録し、スコープを `resolveGrantableScopes()` で絞って保存する。
同意とグラントも記録する。
拒否では、リクエストを `denied` にする。
クライアントは、次のポーリングでトークンか `access_denied` を受け取る。

@spec CIBA Core 1.0 §7.1

[^1]: リクエストを承認し、トークンエンドポイントが読む `auth_time`、スコープ、新しい `grantId` を記録する。`subject` と `csrf_token` の検証は、`approveCibaRequest()` の中で行う。
[^2]: 承認したスコープに、スコープの方針を適用する。`approveCibaRequest()` は要求されたスコープをそのまま `approvedScope` に写すので、方針は承認の後でレコードに適用して保存する。トークンエンドポイントは `approvedScope` を読み、認可サーバーは要求より狭いスコープを許可してよい（RFC 6749 §3.3）。方針は `scopes.ts` の `resolveGrantableScopes()` に書く。
[^3]: `/consent` と同じように同意を記録し、このクライアントの後の認可コードフローで同意画面を省けるようにする（OIDC Core 1.0 §3.1.2.4）。グラントも記録し、その同意を取り消せばこれらのトークンも失効するようにする。
[^4]: グラント ID には、`approveCibaRequest()` に渡してレコードに記録したものと同じ値を渡す（レコードの型では `grantId` を省略できる）。
