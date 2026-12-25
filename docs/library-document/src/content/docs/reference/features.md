---
title: 実装している機能
description: 実装しているエンドポイント、パラメータ、設定の一覧です。
---

実装済みの機能一覧です。ここに記載のない仕様・パラメータは未実装です。

## Endpoints

CLI 生成 OP が公開するエンドポイントです（core を直接使う場合はパスは利用者が決定します）。

| パス | 役割 | 準拠仕様 |
|---|---|---|
| `/authorize` | 認可エンドポイント | OIDC Core 1.0 §3.1.2 / OAuth 2.1 §4.1 |
| `/token` | トークンエンドポイント（拡張機能 `dpop` 有効時は DPoP proof を検査し、トークンを鍵に束縛する。拡張機能 `mtls` 有効時は、`self_signed_tls_client_auth` か `tls_client_auth` を登録したクライアントをクライアント証明書で認証し、証明書束縛を登録したクライアントのトークンをクライアント証明書に束縛する） | OIDC Core 1.0 §3.1.3 / OAuth 2.1 §3.2 / RFC 9449 §5 |
| `/userinfo` | UserInfo エンドポイント（拡張機能 `dpop` 有効時は `Authorization: DPoP` も受け付ける。拡張機能 `mtls` 有効時は、証明書に束縛したトークンを同じ証明書のリクエストにだけ使わせる） | OIDC Core 1.0 §5.3 / RFC 9449 §7 |
| `/login`, `/consent` | ログイン・同意画面（差し替え可能なデフォルト UI 付き）。ログイン方式は加えられ、多要素認証は自分の関数で判定する（[ログイン方式と多要素認証](../../guides/login-methods/)） | OIDC Core 1.0 §3.1.2.3 / §3.1.2.4 |
| `/login/google` | Sign in with Google の `login_uri`（拡張機能 `google-login` 有効時のみ生成） | Google Identity Services |
| `/.well-known/openid-configuration` | Provider Metadata | OpenID Connect Discovery 1.0 |
| `/.well-known/oauth-authorization-server` | Authorization Server Metadata（`openid-configuration` と同じ文書。トグルで無効化可） | RFC 8414 |
| `/.well-known/jwks.json` | JWKS（公開鍵） | RFC 7517 |
| `/introspect` | Token Introspection（トグルで無効化可。拡張機能 `dpop` 有効時は、鍵に束縛したアクセストークンには `cnf` を加え、`token_type` を `DPoP` にする） | RFC 7662 / RFC 9449 §6.2 |
| `/revoke` | Token Revocation（トグルで無効化可） | RFC 7009 |

## Authorization Endpoint

- `response_type` は `code`（Authorization Code Flow）に対応。`implicit-flow` 有効時は、`id_token token` と `id_token`（Implicit Flow。OIDC Core 1.0 §3.2）に、`hybrid-flow` 有効時は `code id_token`、`code token`、`code id_token token`（Hybrid Flow。OIDC Core 1.0 §3.3）にも対応する。値の順序は問わない（`token id_token` は `id_token token` と同じ）
- Implicit Flow は、クライアント登録の `response_types` にその値があるクライアントだけが使える（無ければ `unauthorized_client`）。認可エンドポイントが認可コードの代わりに ID Token（`id_token token` では Access Token も）を返し、トークンエンドポイントもリフレッシュトークンも使わない
- Implicit Flow の要求は `nonce` 必須（OIDC Core 1.0 §3.2.2.1）。redirect_uri は https か、public client のループバックの http に限る。PKCE は認可コードに結び付く仕組みなので、Implicit Flow では検証しない。`offline_access` は無視する（OIDC Core 1.0 §11）
- Hybrid Flow も、クライアント登録の `response_types` にその値があるクライアントだけが使える。認可エンドポイントが認可コードと一緒に ID Token（`code id_token`）、Access Token（`code token`）、または両方（`code id_token token`）をフラグメントで返し、クライアントは認可コードを Authorization Code Flow と同じくトークンエンドポイントで交換する（OIDC Core 1.0 §3.3.3）。認可コードと認可エンドポイントが返した Access Token は一つの grant に属するので、認可コードの再利用や同意の取り消しは両方を失効させる
- Hybrid Flow の要求は、認可エンドポイントが ID Token を返す `code id_token` と `code id_token token` で `nonce` 必須（OIDC Core 1.0 §3.3.2.11）。`code token` では Authorization Code Flow と同じく任意である。PKCE は認可コードに結び付くので検証し、`offline_access` と redirect_uri の扱いも Authorization Code Flow と同じになる
- PKCE は S256 のみ対応で既定必須。`allowNonPkceAuthorizationCodeFlow: true` の場合のみ、明示的な confidential client の完全な非 PKCE リクエストを許可（public client は常に PKCE 必須）
- redirect_uri は登録値との完全一致で検証し、fragment 付き URI は拒否

対応パラメータ:

| パラメータ | 挙動 |
|---|---|
| `scope` | 必須。`openid` を含むリクエストは OpenID Connect のリクエストとして、含まないリクエストは OAuth 2.0 の認可リクエストとして受け付ける（OIDC Core 1.0 §3.1.2.2）。`openid` / `profile` / `email` / `address` / `phone` / `offline_access` に対応。`requireOpenIdScope: true` にすると `openid` のないリクエストを `invalid_scope` で拒否する（[OAuth 2.0 のリクエスト](#oauth-20-のリクエストopenid-なし)） |
| `state` | 認可レスポンスでそのまま返却 |
| `response_mode` | `form_post` に対応（OAuth 2.0 Form Post Response Mode）。認可レスポンス（成功もリダイレクト可能なエラーも）を、リダイレクト URI を `action` とする HTML フォームの hidden フィールドにして、ブラウザから POST させる。応答には `Cache-Control: no-cache, no-store` を付ける。`iss`（RFC 9207）もフィールドに含める。トグル `form-post-response-mode` で無効化できる。`implicit-flow` 有効時は `fragment` にも対応し（OAuth 2.0 Multiple Response Type Encoding Practices §2.1）、パラメータと `iss` をリダイレクト URI のフラグメントで返す。Implicit Flow と Hybrid Flow の既定はフラグメントで、`query` と JARM の `.jwt` 系の指定は `invalid_request` になる（同 §3 / §5）。`response_type=code` の要求は、`response_mode` が未指定か `query` なら従来どおりクエリで返す。それ以外の値は、Experimental 機能 JARM を有効にしたときの `.jwt` 系を除いて無視する |
| `nonce` | ID Token の `nonce` クレームとして返却。Implicit Flow と、認可エンドポイントが ID Token を返す Hybrid Flow（`code id_token`、`code id_token token`）では必須 |
| `prompt` | `none` / `login` / `consent` / `select_account` に対応。`none` と他値の併用は拒否 |
| `display` | `page` / `popup` / `touch` / `wap` のみ受理し、それ以外は拒否（OIDC Core 1.0 §3.1.2.1） |
| `max_age` | 経過時間超過時に再認証を要求。ID Token に `auth_time` を含める |
| `ui_locales` / `claims_locales` | 受理 |
| `acr_values` | 省略可。空白区切りの各値が RFC 6749 §3.3 の scope-token と同じ文字（`"` と `\` を除く表示可能な ASCII 文字）でなければ `invalid_request`。最も優先する値（`AcrResolver` 注入時はその戻り値）を ID Token とアクセストークンの `acr` に反映し、イントロスペクションでも返す |
| `login_hint` | ログイン画面のユーザー名欄に事前入力（OIDC Core 1.0 §3.1.2.1） |
| `id_token_hint` | 署名・クレームを検証（OIDC Core 1.0 §3.1.2.2）。既定では OP 自身の署名鍵で検証 |
| `claims` | JSON をパースし `userinfo` / `id_token` の個別クレーム要求に対応（OIDC Core 1.0 §5.5） |
| `request` | 署名付き Request Object（by value）を検証しクエリパラメータより優先（OIDC Core 1.0 §6.1）。受け付ける alg は `requestObjectSigningAlgValuesSupported`（既定は RS256 / RS384 / RS512 / ES256 / ES384 / ES512）で、discovery の `request_object_signing_alg_values_supported` に広告する。クライアントが `request_object_signing_alg` を登録していれば、その alg の Request Object だけを受け付ける（OIDC Core 1.0 §6.3.2）。鍵は、クライアントが `request_object` の用途に登録した公開鍵か、登録した `jwks_uri` から取得した鍵で、使える alg がヘッダーの `alg` と同じ鍵だけを使う（RFC 8725 §3.1）。`allowUnsignedRequestObject: true` で `alg: none` も互換受理 |
| `request_uri` | URL の `request_uri`（Request Object by reference, OIDC Core 1.0 §6.2）から Request Object を取得し、`request` と同じく検証する。取得は https の公開ホストに限り、512 文字まで、フラグメントを除いて GET し、リダイレクトに従わず、タイムアウト 3 秒、本文 64 KiB までに制限する。取得に失敗すると、リダイレクトせずに固定文言の `invalid_request_uri` で拒否する。`request` との併用は `invalid_request`。`requireRequestUriRegistration: true` では、クライアントが登録した `request_uris` と完全一致する値だけを取得する。discovery は `request_uri_parameter_supported: true` と `require_request_uri_registration` を広告する。トグル `request-object` を外すと `request_uri_not_supported` で拒否する。PAR の `urn:ietf:params:oauth:request_uri:` は PAR が解決する |
| `dpop_jkt` | 拡張機能 `dpop` 有効時のみ。DPoP の鍵の JWK Thumbprint（RFC 7638、SHA-256 を base64url にした 43 文字）で、その認可リクエストから発行する認可コードを鍵に束縛する（RFC 9449 §10）。トークンエンドポイントは、同じ鍵の DPoP proof を送った交換だけを受け付ける（無い・別の鍵なら `invalid_grant`）。Request Object の `dpop_jkt` はクエリより優先し、PAR でプッシュしたパラメータの `dpop_jkt` も読む（PAR エンドポイントも同じ形を確かめ、形が違えば 400 の `invalid_request`）。PAR のリクエストの `DPoP` ヘッダーの DPoP proof の鍵は、`dpop_jkt` として扱う（RFC 9449 §10.1。プッシュした `dpop_jkt` と鍵が違えば 400 の `invalid_dpop_proof`）。空の値は省略と同じに扱い（RFC 6749 §3.1）、JWK Thumbprint の形でない値は `invalid_request` |
| `registration` | 未対応。仕様通り `registration_not_supported` で拒否（OIDC Core 1.0 §3.1.2.6） |

### OAuth 2.0 のリクエスト（`openid` なし）

`scope` に `openid` のない認可リクエストは、OpenID Connect のリクエストではありませんが、OAuth 2.0 の認可リクエストとして処理します（OIDC Core 1.0 §3.1.2.2、RFC 6749 §4.1）。ログインと同意は同じ画面を通り、認可コードを交換するとアクセストークンだけが返ります。

- ID Token は発行しない（トークンレスポンスに `id_token` が無い）
- UserInfo エンドポイントは、そのアクセストークンを `insufficient_scope`（403）で拒否する（OIDC Core 1.0 §5.3.1）
- リフレッシュトークンは、OpenID Connect のリクエストと同じ規則で発行する（クライアントが `grant_types` に `refresh_token` を登録していること）
- `code` 以外の `response_type`（Implicit Flow と Hybrid Flow）は OpenID Connect のフローなので、設定によらず `openid` が必須（無ければ `invalid_scope`）
- `scope` 自体は必須。この OP は既定のスコープを持たないので、`scope` のないリクエストは `invalid_scope` で拒否する（RFC 6749 §3.3）

OpenID Connect のリクエストだけを受け付ける OP に戻すには、`ProviderConfig.requireOpenIdScope` を `true` にします。このとき `openid` のないリクエストは `invalid_scope`、`scope` のないリクエストは `invalid_request` になります（OIDC Core 1.0 §3.1.2.1）。Experimental 機能の PAR とデバイス認可のエンドポイントも同じ設定に従います。CIBA は仕様が `openid` を求めるので、常に必須です（CIBA Core 1.0 §7.1）。

## Token Endpoint

- グラント: `authorization_code` / `refresh_token` / `client_credentials`（`refresh-token`、`client-credentials` のトグルで増減）
- クライアント認証: `client_secret_basic` / `client_secret_post` / `private_key_jwt`（OIDC Core 1.0 §9） / `none`（public client）。1 つのクライアントに `client_secret_basic` と `client_secret_post` の両方を登録可能。1 リクエストに複数の認証方式を併用した場合は拒否（OAuth 2.1 §2.3）
- private_key_jwt: クライアントアサーション（RFC 7523 §3）の alg は RS256 / RS384 / RS512 / ES256 / ES384 / ES512（`none` と HS 系は拒否）。`iss` と `sub` が client_id、`aud` にエンドポイントの URL か issuer、`exp` と `jti` が必須で、同じ `jti` の再送は期限まで拒否する。鍵はクライアントが `private_key_jwt` の用途に登録した公開鍵か `jwks_uri` の鍵。検証の失敗はすべて `invalid_client`、アサーションとシークレットの併用は `invalid_request`。イントロスペクション、リボケーション、PAR、Device Authorization、CIBA のエンドポイントも同じ検証をする（詳細は [CLI Guide の private_key_jwt](../../guides/cli/#private_key_jwt)）
- 認可コード: ワンタイム使用、TTL 既定 300 秒、redirect_uri 一致検証、PKCE `code_verifier` の S256 検証
- DPoP（拡張機能 `dpop` 有効時のみ。RFC 9449 §5）: `DPoP` ヘッダーの DPoP proof を検査し、どのグラントでもアクセストークンをその鍵に束縛する（`token_type` は `DPoP`、JWT のアクセストークンと保存するレコードに `cnf.jkt`）。パブリッククライアントにはリフレッシュトークンも同じ鍵に束縛する。DPoP proof の不備と、`dpop_bound_access_tokens` を登録したクライアントの DPoP proof の無いリクエストは `invalid_dpop_proof`、鍵に束縛した認可コードとリフレッシュトークンを DPoP proof 無しか別の鍵で使ったリクエストは `invalid_grant`、`dpopNonceRequiredAtAuthorizationServer: true` のときに認可サーバーの nonce の無い DPoP proof は `use_dpop_nonce`（どれも 400）。それ以外の `DPoP` ヘッダーの無いリクエストには、これまでどおり Bearer トークンを発行する。詳細は [DPoP（拡張）](../../guides/dpop/#トークンエンドポイント)

### Client Credentials Grant

`client-credentials` 有効時（既定）、トークンエンドポイントは `grant_type=client_credentials`（RFC 6749 §4.4 / OAuth 2.1 §4.2）に応答します。エンドユーザーは関わらず、認証したクライアントが自分自身のアクセストークンを得ます。

- 使えるのは、クライアント登録の `grant_types` に `client_credentials` があるコンフィデンシャルクライアントだけ（無ければ `unauthorized_client`。パブリッククライアントも `unauthorized_client`）
- スコープは、クライアント登録の `scope` にある値だけを発行する（外れれば `invalid_scope`）。`scope` を省くと登録したスコープのすべてになり、スコープを登録していないクライアントにはスコープのないトークンを発行する
- `openid` と `offline_access` は発行しない（`invalid_scope`）。ID Token とリフレッシュトークンも返さない（RFC 6749 §4.4.3）
- アクセストークンの `sub` は `client_id`（RFC 9068 §2.2）。`aud` は issuer で、UserInfo エンドポイントは含めない
- `audience` パラメータ（空白区切り）で発行先のリソースを指定できるのは、`ProviderConfig.clientCredentialsAllowedAudiences` に挙げた値だけ。既定は空で、`audience` を指定したリクエストは `invalid_target` で拒否する（RFC 8707 §2）
- discovery の `grant_types_supported` に `client_credentials` を広告する

詳細は [Client Credentials Grant](../../concepts/client-credentials/) を参照してください。

### Access Token

| 形式 | 説明 |
|---|---|
| `jwt`（既定） | RFC 9068 準拠の自己完結型 JWT。ステートレス検証可能 |
| `opaque` | CSPRNG ベースの不透明文字列。ストア参照 / Introspection で検証し、即時失効に強い |

クレーム: `iss` / `sub` / `aud` / `exp` / `iat` / `nbf` / `jti` / `scope` / `client_id`（RFC 9068 §2.2）。スコープが一つもないトークン（スコープを登録していないクライアントの `client_credentials` グラント）には `scope` を含めない。`acr_values` を要求された（または `AcrResolver` が acr を返した）場合は、ID Token と同じ `acr`（RFC 9068 §2.2.1）も含む。拡張機能 `dpop` で鍵に束縛したトークンは、`cnf`（鍵の JWK Thumbprint の `jkt`。RFC 9449 §6.1）も含む。

`jti` は発行ごとに 128bit の CSPRNG 値を生成する。RS256（RSASSA-PKCS1-v1_5）は決定的な署名方式のため、
`jti` のような発行ごとの可変要素が無いと、同じクレームのトークンを同じ秒に 2 回発行したときに
トークン文字列がバイト単位で一致してしまう。生成される OP はアクセストークン文字列をキーにして
メタデータを保存するので、その場合に後の発行が先のレコードを上書きし、grant 単位の失効が
届かなくなる。生成コードは `jti` をストアへ保存するため、Introspection のレスポンス（RFC 7662 §2.2）に
そのまま現れる。

### ID Token

- RS256 で署名（JOSE ヘッダーに `kid` を含む）
- 必須クレーム: `iss` / `sub` / `aud` / `exp` / `iat`
- 条件付きクレーム: `nonce`（リクエスト時）、`at_hash`（アクセストークン発行時）、`auth_time`（`max_age` / `claims` 要求時）、`acr`（`acr_values` 要求時、または `AcrResolver` が返したとき）、`amr`（`AcrResolver` が返したとき。使ったログイン方式の `amr` が `AcrResolver` の引数に入る）
- Implicit Flow（`implicit-flow` 有効時）は、認可エンドポイントが ID Token を発行する。`nonce` と `auth_time` は常に含め、`response_type=id_token token` では `at_hash` も含める（OIDC Core 1.0 §3.2.2.10）。アクセストークンを返さない `response_type=id_token` では、許可された scope の標準クレーム（`profile` の `name` など）を ID Token に含める（OIDC Core 1.0 §5.4）。どちらの response type でも、`claims` パラメータの `id_token` で個別に要求されたクレームを ID Token に含める（OIDC Core 1.0 §5.5）
- Hybrid Flow（`hybrid-flow` 有効時）の `code id_token` と `code id_token token` では、認可エンドポイントが認可コードと一緒に ID Token を発行する。`nonce`、`auth_time`、認可コードのハッシュ `c_hash` を含め、`code id_token token` では `at_hash` も含める（OIDC Core 1.0 §3.3.2.11）。認可コードの交換でトークンエンドポイントが発行する ID Token は Authorization Code Flow と同じで、`iss` と `sub` は認可エンドポイントのものと一致する（OIDC Core 1.0 §3.3.3.6）。scope の標準クレームは、どの response type でも UserInfo エンドポイントが返す（OIDC Core 1.0 §5.4）。`claims` パラメータの `id_token` で個別に要求されたクレームは、認可エンドポイントの ID Token にも含める（OIDC Core 1.0 §5.5）

### Refresh Token

発行するかどうかは、クライアント登録メタデータ `grant_types` に `refresh_token` があるかで決まる（RFC 7591 §2 の既定は `["authorization_code"]`）。
登録が無いクライアントには発行しない。
発行されても `unauthorized_client` で拒否されるだけの長期資格情報を渡さないためである。

登録があるクライアントには、2 種類のリフレッシュトークンを発行し分ける。

- **online refresh token**：`offline_access` を伴わない付与で発行する。発行元のログインセッションに束縛され、セッションが終わると `invalid_grant` になる。OIDC Core 1.0 §11 が認める「`offline_access` 以外の文脈」にあたる
- **offline refresh token**：`offline_access` が付与された場合に発行する（付与には `prompt=consent` が必要。OIDC Core 1.0 §11）。セッションから独立しており、End-User がログアウトした後も使える

online refresh token を発行せず offline のみに戻すには、`ProviderConfig.onlineRefreshTokenEnabled` を `false` にする。

どちらの種類も次の失効機構を共有する。

- rotation 対応（使用ごとに新トークン発行、ローテーション後の再提示を検知）。`ProviderConfig.refreshTokenRotationEnabled` で止められる
- absolute lifetime で失効（初回発行時刻起点。rotation しても失効時刻は延びない。OAuth 2.1 §6.1）
- idle timeout（最終使用からの経過時間）による失効に対応
- 再発行時の scope 縮小に対応（元グラントを超える scope は拒否）

rotation をしないなら、`ProviderConfig.refreshTokenRotationEnabled` を `false` にする（既定は `true`）。
`refresh_token` グラントでは新しいリフレッシュトークンを発行せず、トークンレスポンスに `refresh_token` を入れない。
提示されたリフレッシュトークンを使用済みにしないので、クライアントは同じものを使い続ける（RFC 6749 §6）。
失効時刻と、online refresh token のログインセッションへの束縛は、rotation するときと変わらない。
RFC 9700 §4.14.2 は、パブリッククライアントのリフレッシュトークンを、送信者制約かローテーションのどちらかで守ることを求めている。
`false` にしても送信者制約の無いパブリッククライアントへの発行は止めないので、どちらにするかは OP を使うプロジェクトが決める。

## UserInfo Endpoint

- Bearer アクセストークンで認証（`invalid_token` / `insufficient_scope` エラー対応）。`openid` スコープのないアクセストークン（OAuth 2.0 のリクエストや `client_credentials` グラントのもの）は `insufficient_scope` で拒否する（OIDC Core 1.0 §5.3.1）
- `dpop` 有効時は DPoP スキーム（`Authorization: DPoP` と、`ath` を入れた DPoP proof）でも認証する。DPoP の鍵に束縛したアクセストークンは、同じ鍵の DPoP proof と一緒のときだけ受け付け、Bearer として提示されたら `invalid_token` で拒否する（RFC 9449 §7.1 / §7.2）。失敗の応答の `WWW-Authenticate` は、`Bearer realm="UserInfo"` に `DPoP algs="…"` のチャレンジを並べ、エラーはトークンを提示したスキームのチャレンジが伝える（トークンのないリクエストでは、どちらも伝えない）。Bearer と DPoP の両方でトークンを送ったリクエスト（`Authorization` を二つ送った、`Authorization: DPoP` にフォームのボディの `access_token` を添えた）は、両方のチャレンジがエラーを伝える 400 の `invalid_request` で拒否する（RFC 9449 §7.2）。ただし、`Authorization` の二つのフィールドを見分けられるのは、ランタイムが二つの値をつないで渡すとき（Hono。Cloudflare Workers でも、Node.js の `@hono/node-server` でも）だけである。二つ目のフィールドを捨てる Node.js の `http` モジュールの上で動く Express、Fastify、Next.js（UserInfo のルートは Node.js ランタイムで動く）は、最初のフィールドのスキームのリクエストとして答える
- `dpop` 有効時に `dpopNonceRequiredAtResourceServer` を `true`（Next.js は `OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1`）にすると、DPoP スキームのリクエストへの、そのスキームを読んだ後のどのレスポンス（成功もエラーも。Next.js が署名鍵を読み込めないときの 503 と、nonce の秘密が 32 バイトより短いときの 500 は除く）にも次の nonce を `DPoP-Nonce` ヘッダーで付け、保護されたリソースが `dpopNonceLifetimeSeconds` 秒（既定は 120）の間に発行した nonce の無い DPoP proof を 401 の `use_dpop_nonce` で拒否する（エラーは `DPoP` のチャレンジが伝える。RFC 9449 §9）。トークンエンドポイントと PAR エンドポイントの nonce は受け付けない。Bearer のリクエストには nonce を渡さず、求めもしない
- scope に応じた標準クレームの返却（OIDC Core 1.0 §5.4）: `profile` / `email` / `address` / `phone`
- `claims` リクエストパラメータによる個別クレーム要求に対応
- 署名付き UserInfo レスポンス（JWT）の生成に対応

## Client Keys

- クライアントの公開鍵は、用途ごとに値で登録するか（`keys`）、クライアントが公開する `jwks_uri`（RFC 7591 §2）を登録する（`jwksUri`）。両方は登録できない
- `jwks_uri` の鍵は、鍵が必要になったときに取得し、応答の `Cache-Control: max-age` を 30 〜 300 秒に丸めた期間だけキャッシュする。キャッシュに無い kid の署名が届くと取り直す（OIDC Core 1.0 §10.1.1。既定で 30 秒に 1 回まで）
- 取得は https の公開ホストに限り、リダイレクトに従わず、タイムアウト 3 秒、本文 64 KiB、鍵 32 個までに制限する。秘密鍵か対称鍵を含む JWK Set は拒否する。取得に失敗した Request Object は、理由を含まない固定文言の `invalid_request_object` で、private_key_jwt のクライアントアサーションは `invalid_client` で拒否する（詳細は [CLI Guide の jwks_uri](../../guides/cli/#jwks_uri)）

## Client Display

- ログイン画面と同意画面は、認可リクエストのクライアントが登録した `client_name`、`logo_uri`、`policy_uri`、`tos_uri`、`client_uri`（OIDC Dynamic Client Registration 1.0 §2）を表示する。`client_name` が無ければ client_id を表示する
- URL は https のものだけを画面に入れ、OP は取得しない。`allowInsecureClientDisplayUris: true`（開発用）で http も入れる。`requireClientDisplayUriHostMatch: true` では、`logo_uri` と `policy_uri` のホストが `redirect_uris` のどれかのホストと同じときだけ入れる（詳細は [CLI Guide のクライアントの表示](../../guides/cli/#クライアントの表示)）

## Signing Keys

- ID Token 署名は RS256（Basic OP 必須アルゴリズム）
- 署名鍵は `SigningKeyProvider` インターフェース（`getSigningKeys()` が鍵の配列を返す）で注入。配列の先頭の鍵で新しいトークンに署名する。TTL 付きキャッシュ（`createCachedSigningKeyProvider`）で鍵ローテーションに追随し、`invalidate()` でキャッシュを捨てると次の呼び出しから新しい鍵を使う（OIDC Core 1.0 §10.1.1）
- 配列の 2 本目以降としてローテーション済み鍵・複数アルゴリズムの鍵を JWKS / Discovery で広告可能
- JWK エクスポートは公開鍵パラメータのみ（秘密鍵パラメータは型レベルで排除）

## Provider Config

CLI 生成コードの `ProviderConfig` で設定できる項目です。

| 項目 | 既定値 | 説明 |
|---|---|---|
| `issuer` | `http://localhost:3000` | Issuer Identifier |
| `accessTokenExpiresIn` | `3600` | アクセストークン有効期間（秒） |
| `idTokenExpiresIn` | `3600` | ID トークン有効期間（秒） |
| `refreshTokenAbsoluteLifetime` | `7776000`（90日） | リフレッシュトークンの絶対寿命（秒） |
| `refreshTokenRotationEnabled` | `true` | `false` にすると、`refresh_token` グラントで新しいリフレッシュトークンを発行せず、クライアントに提示したものを使い続けさせる（refresh-token 機能。OAuth 2.1 §4.3.1 / RFC 6749 §6） |
| `accessTokenFormat` | `'jwt'` | `'jwt'` または `'opaque'` |
| `authorizationCodeTtl` | `300` | 認可コード有効期間（秒） |
| `allowNonPkceAuthorizationCodeFlow` | `false` | confidential client の非 PKCE フローを許可（conformance 互換モード） |
| `requireOpenIdScope` | `false` | `true` にすると、`scope` に `openid` のない認可リクエストを `invalid_scope` で拒否する（OpenID Connect のリクエストだけを受け付ける）。既定では OAuth 2.0 のリクエストとして受け付ける |
| `requireIssuerAsClientAssertionAudience` | `false` | `true` にすると、クライアントアサーションの `aud` に issuer の文字列だけを受け付け、エンドポイントの URL と配列を `invalid_client` で拒否する（FAPI 2.0 Security Profile §5.3.2.1） |
| `requireSenderConstrainedAccessTokens` | `false` | `true` にすると、DPoP の鍵にもクライアント証明書にも束縛できないトークンリクエストを `invalid_request` で拒否し、`token` を含む `response_type` を受け付けない（FAPI 2.0 Security Profile §5.3.2.1）。拡張機能 `dpop` か `mtls` が無いと、トークンを発行できない。実験的な機能 `wag-draft-02` の Workload Authorization Grant は、トークンが束縛の無い `Bearer` なので、いつも拒否する |
| `requireConfidentialClients` | `false` | `true` にすると、パブリッククライアント（`none`）を、登録でも、登録済みのクライアントのリクエストでも受け付けない（トークンなどでは `invalid_client`、認可エンドポイントでは `unauthorized_client`）。discovery の `token_endpoint_auth_methods_supported` から `none` を外す（FAPI 2.0 Security Profile §5.3.2.1） |
| `mtlsEndpointAliases` | `{}` | mTLS のクライアントが呼ぶエンドポイントの別名（メタデータの名前から URL への対応。RFC 8705 §5）。クライアントアサーションの `aud` と DPoP proof の `htu` の検査が別名の URL も受け付け、拡張機能 `mtls` が discovery の `mtls_endpoint_aliases` に出す |
| `clientCredentialsAllowedAudiences` | `[]` | `client_credentials` グラントの `audience` パラメータで要求できるリソースの一覧（client-credentials 機能）。空なら `audience` の指定をすべて `invalid_target` で拒否する |
| `allowUnsignedRequestObject` | `false` | 署名なし（`alg: none`）Request Object の互換受理 |
| `requestObjectSigningAlgValuesSupported` | `['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512']` | 署名付き Request Object に受け付ける alg（request-object 機能） |
| `allowInsecureClientJwksUri` | `false` | クライアントの `jwks_uri` に、http と `localhost`、ループバック・私設・リンクローカルのアドレスを許す（開発用） |
| `clientJwksUriCacheTtlSeconds` / `clientJwksUriCacheMinTtlSeconds` / `clientJwksUriCacheMaxTtlSeconds` | `300` / `30` / `300` | `jwks_uri` の鍵を使う期間（`max-age` が無いとき）と、その下限と上限（秒） |
| `clientJwksUriRefetchIntervalSeconds` | `30` | キャッシュに無い kid で `jwks_uri` を取り直す間隔（秒） |
| `clientJwksUriTimeoutMs` / `clientJwksUriMaxBytes` / `clientJwksUriMaxKeys` / `clientJwksUriCacheMaxEntries` | `3000` / `65536` / `32` / `1000` | `jwks_uri` の取得のタイムアウト（ミリ秒）、文書の上限（バイト）、鍵の数の上限、キャッシュに持つ `jwks_uri` の数の上限 |
| `clientJwksUriPurposes` | `['request_object', 'private_key_jwt', 'dpop', 'self_signed_tls_client_auth']` | `jwks_uri` の鍵を返す `ClientKeyResolver` の用途 |
| `tokenEndpointAuthSigningAlgValuesSupported` | `['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512']` | private_key_jwt のクライアントアサーションに受け付ける alg。discovery の `token_endpoint_auth_signing_alg_values_supported` に広告する。生成 OP は private_key_jwt を必ず広告するので、空にはできない（RFC 8414 §2。空なら core の `buildProviderMetadata` が例外を投げ、`/.well-known/openid-configuration` は 500 になる） |
| `requestUriParameterSupported` | `true` | URL の `request_uri` を取得する（request-object 機能） |
| `requireRequestUriRegistration` | `false` | クライアントが登録した `request_uris` だけを取得する（request-object 機能） |
| `allowInsecureRequestUri` | `false` | `request_uri` に、http と `localhost`、ループバック・私設・リンクローカルのアドレスを許す（開発用。request-object 機能） |
| `requestUriTimeoutMs` / `requestUriMaxBytes` / `requestUriMaxLength` | `3000` / `65536` / `512` | `request_uri` の取得のタイムアウト（ミリ秒）、Request Object の上限（バイト）、`request_uri` の長さの上限（文字。request-object 機能） |
| `allowInsecureClientDisplayUris` | `false` | ログイン・同意画面に http の `logo_uri` などを入れる（開発用） |
| `requireClientDisplayUriHostMatch` | `false` | `logo_uri` と `policy_uri` を、`redirect_uris` のホストと同じときだけ画面に入れる |
| `dpopSigningAlgValuesSupported` | `['ES256', 'ES384', 'ES512', 'PS256', 'PS384', 'PS512', 'RS256', 'RS384', 'RS512', 'EdDSA']` | DPoP proof に受け付ける alg（拡張機能 `dpop`。RFC 9449 §5.1）。discovery の `dpop_signing_alg_values_supported` と、UserInfo エンドポイントの DPoP のチャレンジの `algs` に載る。生成コードの `features/dpop/jwk.ts` の `SUPPORTED_DPOP_SIGNING_ALGS` に無い alg は、挙げても受け付けない |
| `dpopProofMaxAgeSeconds` / `dpopProofLeewaySeconds` | `60` / `60` | DPoP proof を `iat` から何秒まで受け付けるかと、`iat` に許す時計のずれ（秒。拡張機能 `dpop`。RFC 9449 §11.1）。`iat` が「今 − 二つの和」から「今 + `dpopProofLeewaySeconds`」までの DPoP proof を受け付ける |
| `dpopNonceLifetimeSeconds` | `120` | 発行した DPoP の nonce を何秒まで受け付けるか（拡張機能 `dpop`。RFC 9449 §8 / §9） |
| `dpopNonceRequiredAtAuthorizationServer` | `false` | `true` にすると、トークンエンドポイントと PAR エンドポイントが DPoP proof に認可サーバーの nonce を求める（拡張機能 `dpop`。RFC 9449 §8。Next.js は `OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1`） |
| `dpopNonceRequiredAtResourceServer` | `false` | `true` にすると、UserInfo エンドポイントが DPoP proof に保護されたリソースの nonce を求める（拡張機能 `dpop`。RFC 9449 §9。Next.js は `OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1`） |

拡張機能 `dpop` の nonce の秘密は、`ProviderConfig` ではなく、`applyOidc()` の `dpopNonceSecret`（Next.js は環境変数 `OIDC_DPOP_NONCE_SECRET`）で渡します（[DPoP（拡張）の設定](../../guides/dpop/#設定)）。

## Feature Toggles

CLI の `--enable` / `--disable` で `pkce` / `refresh-token` / `client-credentials` / `introspection` / `revocation` / `request-object` / `form-post-response-mode` / `implicit-flow` / `hybrid-flow` / `oauth-authorization-server-metadata` を機能単位で増減できます。`hybrid-flow` は `implicit-flow` を必要とするので、`implicit-flow` を外すときは `hybrid-flow` も外します。詳細は [CLI の使い方](../../guides/cli/) を参照してください。

ログイン・同意画面が認可トランザクションを引き継ぐ仕組みはトグル対象外で、常に同じです。トランザクションの ID は HttpOnly Cookie（`__Host-oidc_txn`）でブラウザに渡し、URL とフォームの `transaction_id` が Cookie と同じリクエストだけを受け付けます。フォームには `csrf_token` も埋め込み、Cookie が指すトランザクションに対して照合します。`POST /login`・`POST /consent` は、ブラウザが付ける `Sec-Fetch-Site` / `Origin` で OP 自身の画面から送られたことも確かめます（OIDC Core 1.0 §3.1.2.3 / §3.1.2.4。詳細は [CLI Guide の Auth Transaction](../../guides/cli/#auth-transaction-cookie--csrf_token)）。

さらに、任意で足す**拡張機能**があります。API が不安定なことを理由に分けた Experimental とは別カテゴリで、既定では無効です。`google-login` の実装は別 package（`@maronn-openid-connect/google-login`）にあり、`dpop` のコードはすべて生成コードに入ります。

| 機能名 | 内容 | 実装 |
|---|---|---|
| `google-login` | ログイン画面に「Google でログイン」（Sign in with Google、redirect mode）を追加し、`POST /login/google` で Google の ID トークンを受け取って OP のセッションを確立する。詳細は [Google ログイン（拡張）](../../guides/google-login/) | `@maronn-openid-connect/google-login`（Node.js 22 以上限定） |
| `dpop` | DPoP（RFC 9449）。トークンエンドポイントが `DPoP` ヘッダーの DPoP proof を検査し、アクセストークン（パブリッククライアントにはリフレッシュトークンも）をその鍵に束縛する（`token_type` は `DPoP`）。UserInfo エンドポイントは、束縛したトークンを `Authorization: DPoP` と同じ鍵の DPoP proof でだけ受け付ける。認可リクエストの `dpop_jkt` と、`par` を有効にしたときの PAR のリクエストの DPoP proof の鍵は、認可コードを鍵に束縛する。`dpop_bound_access_tokens` を登録したクライアントには、どのトークンリクエストにも DPoP proof を求める。設定で、サーバーが発行する nonce（`DPoP-Nonce`）を DPoP proof に求められる。詳細は [DPoP（拡張）](../../guides/dpop/) | 生成コードの `features/dpop/`（package なし。Web Crypto だけで動き、エッジランタイムでも動く） |

## Custom Scopes

生成 OP が受け付けるスコープは、標準スコープ（`openid` / `profile` / `email` / `address` / `phone` / `offline_access`）に加えて、CLI の `--scope` で宣言できます。宣言したスコープは生成された `scopes.ts` に書き込まれ、discovery の `scopes_supported` に載り、認可エンドポイントは宣言していないスコープを `invalid_scope` で拒否します（RFC 6749 §3.3）。

「誰にどのスコープを許すか」は CLI のオプションではなく、生成された `scopes.ts` の `resolveGrantableScopes()` に書きます。同意・SSO・`prompt=none`・device / CIBA の承認から呼び出された状態で生成されるので、この 1 関数を書き換えるだけで全経路に反映されます。宣言が無ければ許容リストのチェックはどの値も拒否せず、既定の生成物の挙動は変わりません。詳細は [CLI の使い方](../../guides/cli/#custom-scopes) を参照してください。
