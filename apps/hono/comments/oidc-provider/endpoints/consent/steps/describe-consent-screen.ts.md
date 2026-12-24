## describeConsentScreen

同意フォームに表示する内容を返す。

内容は、トランザクションの `csrf_token`、クライアントの表示（`client_id` を含む）、エンドユーザーに許可を求めるスコープである。
クライアントの表示は、`clientResolver` で引いたクライアントの `client_name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri` で、表示してよい URL だけに絞る（client-display.ts の `resolveClientDisplay()`、OIDC Dynamic Client Registration 1.0 §2 / §9.1）。
スコープは、要求されたもののうち、このエンドユーザーに許可できるものに絞る。

@spec OIDC Dynamic Client Registration 1.0 §2

[^1]: 表示するスコープは、このエンドユーザーが実際に許可できるものに絞る（scopes.ts の `resolveGrantableScopes()`）。サブジェクトは、`/login`（SSO でログイン画面を省いたときは `/authorize`）がこのトランザクションのために保存した認証セッションから読む。認証セッションがなければ絞り込みに使うサブジェクトがないので、要求されたスコープをそのまま表示する。その場合は、`submitConsent()` が同じ認証セッションの欠落で処理を止める。
