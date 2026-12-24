## issueImplicitTokens

トークンを発行し、認可レスポンスのパラメータを返す。

ID トークンを発行し、`response_type=id_token token` ではアクセストークンも発行してそのレコードを保存する。
返すのは、認可レスポンスのパラメータ（`state` を含む）とグラント ID である。

入力に `sid` があれば、ID トークンに入れる（呼び出し元が `idTokenSidOf()` で決める）。

呼び出す時点で、トランザクションは `completeAuthTransaction()` で終わっている。
トランザクションのストアに `recordTokenIssued()` があれば、そのトランザクションからトークンを発行したことを記録する（`db/sql` と `db/kv` のストアにはある）。

@throws {AuthorizationError} `server_error`: クライアントが登録した `alg` の ID トークンの署名鍵がないとき。
  このエラーは、リクエストのほかのエラーと同じくクライアントへリダイレクトで返る。
@spec OIDC Core 1.0 §3.2.2.5
@spec OIDC Front-Channel Logout 1.0 §3
@spec OIDC Back-Channel Logout 1.0 §2.1

[^1]: レスポンス全体で一つの時刻を使い、トークンと保存するレコードの `iat` と `exp` を揃える。
[^2]: `response_type=id_token token` では、ID トークンと一緒に返すアクセストークンを発行する。
[^3]: スコープに対応するクレームを ID トークンに含めるのは、`response_type=id_token` のときだけである。このレスポンスタイプでは、UserInfo エンドポイントに使うアクセストークンを発行しないためである（OIDC Core 1.0 §5.4）。`claims` パラメータの `id_token` で要求されたクレームは、レスポンスタイプによらず ID トークンに含める（OIDC Core 1.0 §5.5）。
[^4]: 呼び出し元が `sid` を渡したとき（ログアウトの機能のどれかが有効なとき）は、`issue-id-token` ステップと同じく、セッションを示す `sid` を入れる（Front-Channel Logout 1.0 §3、Back-Channel Logout 1.0 §2.1）。利用者のクレームを入れた後に入れるので、同じ名前のクレームがあってもこの値が残る。`sid` は OP が決める値なので、この後で独自のクレームを加えるときは `sid` を上書きしない。
[^5]: 独自のクレームを ID トークンに加えるときは、`endpoints/token/` の `issue-id-token` ステップと同じく、ここに書く。

## selectImplicitSigningKeys

アクセストークンと ID トークンの署名鍵を選んで返す。

`endpoints/token/` の `select-signing-keys` ステップと同じ方法で選ぶ。
アクセストークンには、汎用の署名鍵の先頭を使う。
ID トークンには、クライアントが `id_token_signed_response_alg` に登録した `alg`（未登録なら RS256）の鍵を、ID トークンの署名鍵から選ぶ（OIDC Dynamic Client Registration 1.0 §2）。

@throws {AuthorizationError} `server_error`: その `alg` の ID トークンの署名鍵が登録されていないとき。

## resolveImplicitAcrAmr

トークンに含める `acr` と `amr` を決めて返す。

`endpoints/token/` の `resolve-acr-amr` ステップが認可コードに対して行うのと同じ方法で決める。
要求された `acr` の値は `acr_values` から取り、なければ `claims.id_token.acr.values` から取る（OIDC Core 1.0 §5.5.1.1）。
アプリが `acrResolver` を設定していれば、要求された値を渡し、返った `acr` と `amr` を使う。
`acrResolver` がなければ、要求された値のうち最も優先する値（先頭の値）を `acr` にし、`amr` は含めない。

## issueImplicitAccessToken

アクセストークンを発行し、レコードを保存して返す。

`endpoints/token/` の `issue-access-token` ステップと `persist-access-token` ステップが認可コードに対して行うのと同じ方法で、発行と保存をする（RFC 9068 §2.2、RFC 7662 §2.2）。
アクセストークンの形式は `config.accessTokenFormat` に従い、JWT か不透明な文字列になる。
`response_type=id_token token` のアクセストークンのほか、`hybrid-flow` 機能も、この関数を使い、認可コードと一緒に返すアクセストークンを認可コードと同じグラントで発行する。

レコードには、発行のもとになったトランザクションの ID（`transactionId`）も記録する。
インプリシットフローには、トランザクションを指す認可コードがないためである。

[^6]: `aud` には OP 自身の UserInfo エンドポイントを必ず含め、要求されたオーディエンスをその後ろに加える（RFC 9068 §3、core の `buildAccessTokenAudience()`）。
