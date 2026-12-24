## validateClientCredentialsGrantAllowed

クライアントが `client_credentials` を登録していなければ拒否する。

クライアントの `grantTypes` に `client_credentials` がなければ、`TokenError`（`unauthorized_client`）を投げる（RFC 6749 §5.2）。
`grantTypes` を登録していないクライアントの既定値は `["authorization_code"]` なので（RFC 7591 §2）、このグラントを使うクライアントは明示して登録する。

@spec RFC 6749 §5.2
@spec RFC 7591 §2
@throws {TokenError} `unauthorized_client`: クライアントが `client_credentials` を登録していないとき

## validateClientCredentialsConfidentialClient

パブリッククライアントなら拒否する。

client_credentials グラントは、コンフィデンシャルクライアントだけが使える（RFC 6749 §4.4 の MUST、OAuth 2.1 §4.2）。
認証方式に `none` を登録したクライアント（パブリッククライアント）は `client_id` を名乗るだけで認証していないので、`TokenError`（`unauthorized_client`）を投げる。
`grantTypes` に `client_credentials` を誤って登録したパブリッククライアントにも、トークンを発行しない。

@spec RFC 6749 §4.4
@spec OAuth 2.1 §4.2
@throws {TokenError} `unauthorized_client`: パブリッククライアントのとき

## validateClientCredentialsScopeAllowed

発行できないスコープが要求されたら拒否する。

`requestedScopes` に `openid` か `offline_access`（{@link CLIENT_CREDENTIALS_FORBIDDEN_SCOPES}）があれば、その値をエラーの説明に並べて `TokenError`（`invalid_scope`）を投げる。
どちらもエンドユーザーの認可を前提にしたスコープで、エンドユーザーが関わらないこのグラントでは発行できない。

@spec OIDC Core 1.0 §3.1.2.1
@spec OIDC Core 1.0 §11
@spec RFC 6749 §4.4.3
@throws {TokenError} `invalid_scope`: `openid` か `offline_access` を含むとき

## validateClientCredentialsScopeRegistered

クライアントに登録されていないスコープが要求されたら拒否する。

`requestedScopes` のうち、クライアントの登録メタデータ `scope`（RFC 7591 §2）にない値があれば、その値をエラーの説明に並べて `TokenError`（`invalid_scope`）を投げる。
スコープを登録していない（`registeredScope` が `undefined`）クライアントには、どのスコープも発行しない。

認可エンドポイントでは、スコープを登録していないクライアントを制限しない（{@link validateClientScope}）。
そこではエンドユーザーが同意画面で要求を確かめるが、このグラントにはその確認がないので、クライアントごとの登録だけを根拠にする。

@spec RFC 7591 §2
@spec RFC 6749 §4.4.2
@throws {TokenError} `invalid_scope`: クライアントに登録されていない値を含むとき

## resolveClientCredentialsScope

発行するスコープを決めて返す。

`requestedScope`（リクエストの `scope` パラメータ）があれば、半角空白で分けて重複を取り除き、次の順に確かめてから返す。
- 値が一つもない（空文字列や空白だけ）なら `invalid_scope`。
- `openid` か `offline_access` を含むなら `invalid_scope`（{@link validateClientCredentialsScopeAllowed}）。
- クライアントに登録されていない値を含むなら `invalid_scope`（{@link validateClientCredentialsScopeRegistered}）。

`scope` パラメータがなければ、あらかじめ決めた既定値として、クライアントに登録されたスコープから `openid` と `offline_access` を除いたものを返す（RFC 6749 §3.3）。
スコープを登録していないクライアントには、空の配列を返す。

@spec RFC 6749 §4.4.2
@spec RFC 6749 §3.3
@spec RFC 7591 §2
@throws {TokenError} `invalid_scope`: 要求されたスコープが空のとき、発行できない値を含むとき、またはクライアントに登録されていない値を含むとき

## resolveClientCredentialsAudience

要求されたオーディエンスを検証して返す。

`requestedAudience`（リクエストの `audience` パラメータ）がなければ `undefined` を返し、呼び出し側は既定の `aud` でトークンを発行する。
あれば半角空白で分けて重複を取り除き、すべての値が `allowedAudiences`（この認可サーバーがこのグラントで発行先にしてよいリソースの一覧）にあることを確かめてから返す。
値が一つもないとき（空文字列や空白だけのとき）と、一覧にない値を含むときは、`TokenError`（`invalid_target`）を投げる（RFC 8707 §2）。

`allowedAudiences` が空なら、`audience` を指定したリクエストをすべて拒否する。
エンドユーザーの同意がないグラントで、クライアントが名乗っただけのリソースを `aud` に入れないためである（RFC 9068 §3 は、リソースサーバーが `aud` で自分宛てのトークンかを確かめることを求める）。

@spec RFC 8707 §2
@spec RFC 9068 §3
@throws {TokenError} `invalid_target`: 要求されたオーディエンスが空のとき、または許可されていない値を含むとき

## buildValidatedClientCredentialsRequest

検証済みの client_credentials グラントのリクエストを返す。

それまでのステップの結果から、`grantType` が `client_credentials` のリクエストを組み立てる。
クライアント ID とサブジェクトには、どちらも認証したクライアントの ID を入れる。
リソースオーナーが関わらないグラントのアクセストークンでは、`sub` をクライアントを示す値にするためである（RFC 9068 §2.2）。

クライアントの ID とエンドユーザーのサブジェクトが同じ値になりうる構成では、リソースサーバーが両者を取り違えないように、呼び出し側で名前空間を分ける（RFC 9068 §5）。

@spec RFC 9068 §2.2
@spec RFC 9068 §5

## buildClientCredentialsTokenResponse

client_credentials グラントのトークンレスポンスのボディを返す。

`access_token`、`token_type`（`Bearer`）、`expires_in` を入れ、発行したスコープがあれば `scope`（空白区切り）も入れる。
リフレッシュトークンは入れない（RFC 6749 §4.4.3 の SHOULD NOT）。
クライアントは同じ認証情報でいつでも新しいアクセストークンを得られるので、リフレッシュトークンは要らない。
エンドユーザーの認証を表す ID トークンも入れない。

@spec RFC 6749 §4.4.3
@spec RFC 6749 §5.1
