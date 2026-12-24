## issueHybridTokens

認可コードとトークンを発行し、パラメータを返す。

`response_type` に応じて、認可コードと一緒に ID トークン（`code id_token`）、アクセストークン（`code token`）、またはその両方（`code id_token token`）を発行する。
認可コードはストアに保存し、アクセストークンを発行したときはそのレコードも保存する。
認可リクエストを鍵に束縛したとき（`codeConfirmation`。DPoP の `dpop_jkt`、RFC 9449 §10）は、その確認を `cnf` として認可コードのレコードに入れる。
返すのは、認可レスポンスのパラメータ（`code` と `state` を含む）、グラント ID、保存した認可コードである。

呼び出す時点で、トランザクションは `completeAuthTransaction()` で終わっている。
`db/sql` と `db/kv` のストアは、認可コードをそのトランザクションに結び付けて記録し、認可コードが交換されたときにトークンを発行したことを記録する。

@throws {AuthorizationError} `server_error`: クライアントが登録した `alg` の ID トークンの署名鍵がないとき。
  このエラーは何かを保存する前に投げ、リクエストのほかのエラーと同じくクライアントへリダイレクトで返る。

[^1]: レスポンス全体で一つの時刻を使い、認可コード、トークン、保存するレコードの `iat` と `exp` を揃える。
[^2]: 認可コードを保存する前に、署名鍵を選ぶ。保存の前に選ぶのは、OP が鍵を持たない `alg` を登録したクライアントのときに、何も保存しないまま失敗させるためである。`code token` では認可エンドポイントが ID トークンを返さないので、ID トークンの署名鍵は選ばない。
[^3]: `issue-authorization-code` ステップと同じ方法で、認可コードを作る。認可コードには、トークンエンドポイントで使うリクエストの内容（スコープ、`nonce`、PKCE の `code_challenge`、`claims`、`acr_values`、`audience`）を含める。オンラインのリフレッシュトークンを OP のセッションに結び付けるため、セッション ID も含める。有効期間は `config.authorizationCodeTtl` 秒である（OIDC Core 1.0 §3.1.3.1）。
[^4]: 認可リクエストを鍵に束縛したとき（DPoP の `dpop_jkt`、RFC 9449 §10）は、その `cnf` を認可コードのレコードに引き継ぐ。
[^5]: `code token` と `code id_token token` では、認可コードと一緒に返すアクセストークンを、認可コードと同じグラントで発行する。
[^6]: `code id_token` と `code id_token token` では ID トークンを発行し、`c_hash` で認可コードに、`at_hash` でアクセストークンに結び付ける。

## issueHybridIdToken

認可コードと一緒に返す ID トークンを署名して返す。

ID トークンには、インプリシットフローと同じく `nonce`（このレスポンスタイプでは必須）と `auth_time` を含め、認可コードの `c_hash` を付ける（OIDC Core 1.0 §3.3.2.11）。
アクセストークンも一緒に返すとき（`code id_token token`）は、`at_hash` も付ける。
スコープに対応するクレームは含めず、`claims` パラメータの `id_token` で要求されたクレームだけを含める（OIDC Core 1.0 §5.4、§5.5）。

入力に `sid` があれば、それも入れる（呼び出し元が `idTokenSidOf()` で決める）。

トークンエンドポイントは、この認可コードに対して、同じ `iss` と `sub` の ID トークンを別に発行する（OIDC Core 1.0 §3.3.3.6）。
その ID トークンの `sid` も、認可コードに入れた同じセッション ID から計算するので、この ID トークンの `sid` と同じ値になる。

@spec OIDC Core 1.0 §3.3.2.11
@spec OIDC Front-Channel Logout 1.0 §3
@spec OIDC Back-Channel Logout 1.0 §2.1

[^7]: `claims` パラメータに `id_token` のメンバーがあるときだけ、ユーザーのクレームを取得する（OIDC Core 1.0 §5.5）。スコープに対応するクレームは、認可コードに対して発行するアクセストークンで UserInfo エンドポイントから取得するので、ID トークンには含めない（OIDC Core 1.0 §5.4）。
[^8]: 呼び出し元が `sid` を渡したとき（ログアウトの機能のどれかが有効なとき）は、`issue-id-token` ステップと同じく、セッションを示す `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。利用者のクレームを入れた後に入れるので、同じ名前のクレームがあってもこの値が残る。`sid` は OP が決める値なので、この後で独自のクレームを加えるときは `sid` を上書きしない。
[^9]: 独自のクレームを ID トークンに加えるときは、`endpoints/token/` の `issue-id-token` ステップと同じく、ここに書く。
