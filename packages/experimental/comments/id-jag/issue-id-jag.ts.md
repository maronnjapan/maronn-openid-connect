## IdJagIssuanceContext.actorTokenResolver

actor_token の内容検証を担うデプロイ側フック。受理したすべての種別が
このフックを通る。未注入なら actor_token は固定文言で拒否される。
ID トークンを検証する実装は resolveIdJagActor を使える。

## IdJagIssuanceContext.now

現在時刻。テストと決定的な期限計算のために注入できる

## matchesIdJagIssuanceRequest

リクエストが ID-JAG の発行を求めるなら true を返す。

`grant_type` がトークン交換の URN（`urn:ietf:params:oauth:grant-type:token-exchange`）で、`requested_token_type` が ID-JAG の種類（`urn:ietf:params:oauth:token-type:id-jag`）のときだけ true を返す。
`requested_token_type` は、前後の空白を除いてから比べる。

生成されたコードは、リクエストをどちらの処理に回すかを決めるために、既存のトークン交換の分岐より前にこの関数を呼ぶ。
そうすることで、両方の機能を同時に有効にしても、リクエストが正しい側で処理される。

@spec ID-JAG draft §4.3

## authorizeIdJagIssuanceClient

クライアントが ID-JAG を要求できなければ例外を投げる。

クライアントの `grantTypes` にトークン交換のグラントタイプ（`urn:ietf:params:oauth:grant-type:token-exchange`）がないとき、またはパブリッククライアントのときに、`unauthorized_client` の {@link IdJagError} を投げる。

ID-JAG draft §9.1 は、この仕様をコンフィデンシャルクライアントに限ることを推奨（SHOULD）しており、この機能はそれをパブリッククライアントの拒否まで強めている（トークン交換の機能と同じ設計上の判断）。
ID-JAG はユーザーの同意なしに発行されるので、発行を要求できる相手を縛るものはクライアント認証しかないためである。

@throws {IdJagError} `unauthorized_client`: トークン交換のグラントタイプが登録されていないとき、またはパブリッククライアントのとき
@spec ID-JAG draft §9.1

[^1]: `grantTypes` が登録されていなければ、`['authorization_code']` として扱う（OIDC Dynamic Client Registration 1.0 §2、RFC 7591 §2）。そのため、ID-JAG を要求できるのは、トークン交換の URN を明示的に登録したクライアントだけである。

## parseIdJagIssuanceParams

パラメータを検証し、ID-JAG の発行に必要な値を返す。

次のどれかに当てはまるときは、`invalid_request` の {@link IdJagError} を投げる。
- `subject_token`、`subject_token_type`、`audience` のどれかがない。
- `subject_token_type` が、受け付ける種類（ID トークン。`allowRefreshTokenSubjects` が true ならリフレッシュトークンも）でない。
- `resource` が、フラグメントのない絶対 URI でない。
- `allowActorTokens` が true でないのに、`actor_token` か `actor_token_type` がある。
- `allowActorTokens` が true で、`actor_token` と `actor_token_type` の片方だけがある、または `actor_token_type` が {@link ACTOR_TOKEN_TYPES_SUPPORTED} にない。
- `authorization_details` がある。

パラメータの値は前後の空白を取り除いて使い、空文字列や空白だけの値は、送られなかったものとして扱う（トークン交換の機能と同じ規則）。
受け付けるサブジェクトの種類とアクターの可否は {@link IdJagIssuanceParseOptions} で決まり、既定ではどちらも無効である（ID トークンのサブジェクトだけを受け付ける）。

@throws {IdJagError} `invalid_request`: 上のどれかに当てはまるとき
@spec ID-JAG draft §4.3

[^2]: 受け付けるサブジェクトの種類を決める。ID-JAG draft §4.3 では、アイデンティティアサーション（この機能では ID トークン）の受け付けは必須（MUST）で、リフレッシュトークンは任意（MAY）である。`saml2` は、この OP が SAML を発行しないので受け付けない（この機能の対象外）。
[^3]: `audience` がなければ `invalid_request` を投げる（ID-JAG draft §4.3 で必須）。RFC 8693 では任意（OPTIONAL）だが、このプロファイルが必須に強めており、値は ID-JAG の `aud` クレームになる。
[^4]: `resource` がフラグメントのない絶対 URI でなければ、`invalid_request` を投げる（RFC 8707 §2。クエリは含んでもよい）。
[^5]: アクターを受け付けない設定では、`actor_token` と `actor_token_type` を拒否する。ID-JAG draft §4.3 は `actor_token` を送れることだけを定め、処理の規則を定めていない（§9.7 で将来の拡張としている）。規則を有効にしていない設定で受け取ると、委譲の権限を実際より大きく示すおそれがあるので、明示的に拒否して安全側に倒す。
[^6]: `actor_token_type` は、`actor_token` があるときは必須（REQUIRED）で、ないときは含めてはならない（MUST NOT、RFC 8693 §2.1）。
[^7]: RFC 8693 §3 が定めるトークンの種類の識別子を、種類で区別せずに受け付ける。ここで検証するのはリクエストの形までで、トークンの内容はリゾルバが検証する。
[^8]: `authorization_details`（RFC 9396）には対応していないので、明示的に拒否する（この機能の対象外）。無視して発行すると、要求より狭い権限の ID-JAG が、要求どおりに発行されたと誤解されるおそれがある。

## resolveIdJagSubject

ID トークンを検証し、サブジェクト情報を返す。

`subject_token` の ID トークンの検証は、core から写した `validateIdTokenHint()` に任せる。
署名（事前に登録した JWKS の鍵だけを使い、`kid` か `alg` で鍵を選ぶ）、`iss`、`aud`、`exp` と `iat`（許容する時刻のずれは 60 秒）を検証し、`alg: none` と、外部から鍵を取得するヘッダー（`jku`、`jwk`、`x5u`、`x5c`）を拒否する。

`aud` には、認証したクライアントの `client_id` を期待する。
ID-JAG draft §4.3.3 は、IdP がアサーションを検証し、その `aud` がクライアント認証の `client_id` と一致することを確かめるよう求めている（MUST）。
ほかのクライアント宛てに発行された ID トークンを持ち込めないようにするためである。

返すのは `sub` と、ID トークンにあるときだけ `auth_time`、`acr`、`amr` の値である。

失敗の理由は、レスポンスから区別できない（説明は {@link SUBJECT_TOKEN_INVALID_DESCRIPTION} で固定）。
`validateIdTokenHint()` が `IdTokenHintError` 以外の例外を投げたときは、そのまま投げる。

@throws {IdJagError} `invalid_request`: ID トークンの検証に失敗したとき（説明は固定）
@spec ID-JAG draft §4.3.3

[^9]: `auth_time`、`acr`、`amr` は、ID トークンにあるときだけ ID-JAG に引き継ぐ（ID-JAG draft §3.1 の OPTIONAL）。リソース側の認可サーバーが、認証の状況を評価するときに使う。

## resolveIdJagSubjectFromRefreshToken

リフレッシュトークンを検証し、サブジェクト情報を返す。

`subject_token` がリフレッシュトークンのときに使う（ID-JAG draft §4.3.2）。
ID-JAG draft §4.3.3 は、このとき IdP が通常の `refresh_token` グラントと同じ方法で検証するよう求めている（MUST）。
この関数は、core から写した `refresh_token` グラントの関数を使って、ストアにあること（この OP が発行し、失効していないこと）、ローテーション済みでないこと、認証したクライアントに発行されたこと、期限切れでないこと、オンラインのリフレッシュトークンならログインのセッションが続いていることを確かめる。

ローテーション済みのトークンを再び提示されたときは、`refresh_token` グラントと同じく、リゾルバが `revokeTokensByGrantId()` を持っていれば同じグラントのトークンをまとめて失効させてから拒否する。

リフレッシュトークン自体は消費しない（ローテーションしない）。
この交換は `refresh_token` グラントではなく、クライアントは同じリフレッシュトークンで ID-JAG を繰り返し要求できる（ID-JAG draft §4.4.3 が想定する使い方）。

サブジェクトの情報は、リフレッシュトークンに保存された値（`subject`、`authTime`、`acr`、`amr`）から組み立てる。
これは、新しいアイデンティティアサーションを発行するときと同じようにサブジェクトのクレームを取得するという ID-JAG draft §4.3.3 の推奨（SHOULD）に当たり、ID トークンのときと同じ情報が得られる。
ただし、`openid` スコープを持たないグラントのリフレッシュトークンは拒否する。
ID トークン（アイデンティティアサーション）を発行しえないグラントのトークンは、ID トークンの代わりにならないためである。

失敗の理由は、レスポンスから区別できない（説明は {@link SUBJECT_TOKEN_INVALID_DESCRIPTION} で固定）。
`TokenError` だけを捕まえ、ほかの例外はそのまま投げる。
写した関数が投げる `TokenError` のほかに、リゾルバが投げた core の `TokenError` も捕まえる（{@link isTokenError}）。

@throws {IdJagError} `invalid_request`: リフレッシュトークンの検証に失敗したとき、またはグラントが `openid` スコープを持たないとき（説明は固定）
@spec ID-JAG draft §4.3.3
@spec ID-JAG draft §4.4.3

[^10]: ローテーション済みのトークンが再び提示されたら、盗まれた兆候とみなし、同じグラントのトークンを失効させてから拒否する（OAuth 2.1 §4.3.1）。`refresh_token` グラントと同じ処理である。
[^11]: オンラインのリフレッシュトークンは、ログインのセッションが続いている間だけ有効である（`refresh_token` グラントと同じ判定）。セッションのリゾルバが渡されていないのにオンラインのトークンが提示されたら、確かめられないので拒否する。

## resolveIdJagActor

ID トークンのアクターを検証し、`act` の値を返す。

{@link IdJagActorTokenResolver} の実装の一つで、特別な経路ではない。
生成されたコードは既定のリゾルバとしてこの関数を呼ぶが、利用者が差し替えられる。

ID-JAG draft §4.3 は `actor_token` の処理の規則を定めず、§9.7 が拡張の指針を示すだけなので、この実装は §9.7 の指針に従って次のように決めている:
- `actor_token` は、サブジェクトと同じく、この OP が発行した ID トークンで、`aud` が認証したクライアントと一致すること。
  関係のないトークンや、より信頼できないトークンを持ち込んで、アクターの権限を実際より大きく見せられないようにする。
- `act` に入れるのは、アクターの `sub` だけにする。
  不要な属性を、別のドメインに渡さない。
- `sub`（リソースオーナー）と `act`（アクター）は、クレームの構造で区別する。

検証は、{@link resolveIdJagSubject} と同じく、core から写した `validateIdTokenHint()` に任せる。
失敗の理由は、レスポンスから区別できない（説明は {@link ACTOR_TOKEN_INVALID_DESCRIPTION} で固定）。

@throws {IdJagError} `invalid_request`: ID トークンの検証に失敗したとき（説明は固定）
@spec ID-JAG draft §9.7

## resolveIdJagActorToken

`actor_token` をリゾルバで検証し、`act` の値を返す。

受け付けたどの種類の `actor_token` も、同じようにこの関数を通る（種類による場合分けはライブラリにない）。
ライブラリが検証するのは、リクエストの形（解析済み）と、リゾルバが返した値の形までである。
トークンの内容（署名、失効、誰のトークンか）は、{@link IdJagActorTokenResolver} の約束どおりリゾルバが検証する。

リゾルバが返した値は形を確かめながら写し、`sub` と `act` 以外の属性は `act` クレームに入れない（ID-JAG draft §9.7 の、開示を最小にする指針）。
入れ子の `act`（`actor_token` 自体が委譲で発行されたとき）は、そのまま発行できる。

リゾルバが渡されていない設定では、どの `actor_token` も内容を検証できないので、固定の説明で拒否する。

@throws {IdJagError} `invalid_request`: リゾルバが渡されていないとき、またはリゾルバが `null` を返したとき（説明は固定）。
  リゾルバ自身が投げた `IdJagError` も、そのまま投げる。
@throws {Error} リゾルバが不正な形のアクターを返したとき（利用者側の誤り）。
  生成されたコードの共通の `catch` が `server_error` にする。
@spec ID-JAG draft §9.7

## copyActorChain

アクターの連鎖を、形を確かめながら写して返す。

リゾルバが返した値の検証を兼ねる。
各階層の `sub`（空でない文字列）と、同じ形の入れ子の `act` だけを写し、ほかの属性は捨てる。
どこかの階層の形が崩れていれば、`undefined` を返す。

## validateIdJagAudience

`audience` が許可されていなければ例外を投げる。

次のときに `invalid_target` の {@link IdJagError} を投げる。
- `audience` が、この OP 自身の `issuer` と同じとき。
  ID-JAG draft §9.3 は、IdP が自分の発行した ID-JAG に対して同じドメインの中でアクセストークンを発行することを禁じており、自分の `issuer` を宛先とする要求はその禁じられた構成そのものである。
  受け取る側の `iss` の検証と合わせて、二重に防ぐ。
- `audience` が許可リスト（`allowedAudiences`、既定は空）にないとき。
  このときの `error_description` は固定の文言にし、リストの内容や、どこまで一致したかを返さない。

`issuer` の識別子どうしは、文字列の完全一致で比べる（RFC 8414 §2）。

@throws {IdJagError} `invalid_target`: `audience` がこの OP の `issuer` と同じとき、または許可リストにないとき
@spec ID-JAG draft §9.3

[^12]: 利用者が自分で直せる設定の誤りなので、この場合だけ理由を説明に書く。この OP の `issuer` は公開されている情報なので、理由を返しても、隠したい情報を推測する手がかりにはならない。

## validateIdJagScope

要求された `scope` を検証し、ID-JAG に入れる値を返す。

`allowedScopes` が設定されていれば、要求された値がすべてその中にあるときだけ、要求された値（重複を除いたもの）を返す。
一つでもなければ、`invalid_scope` の {@link IdJagError} を投げる。
`allowedScopes` が設定されていなければ、要求された値をそのまま返す。

ID-JAG draft §4.3.3 では、IdP はポリシーを評価し、要求の一部だけを許可してもよい。
設定されていないときに要求をそのまま許すのは、`scope` の意味がリソース側の認可サーバーのドメインに属し、受け取る側でも同じ絞り込みの方針が働くためである（設計上の判断。機能の仕様書の、設定値の節を参照）。

@throws {IdJagError} `invalid_scope`: `allowedScopes` にない値を要求したとき
@spec ID-JAG draft §4.3.3

## buildIdJagClaims

発行する ID-JAG のクレームを組み立てて返す。

クレームは次のように決める。
- `iss` はこの OP の `issuer`、`sub` はサブジェクトの `sub`、`aud` は `audience` である。
- `client_id` は、交換を要求した認証済みのクライアントの `client_id` である。
  ID-JAG draft §5 は、リソース側の認可サーバーで別の `client_id` を使う対応付けも認めているが、この機能はその対応付けを扱わず、両方の認可サーバーで同じ `client_id` を使う前提に固定している。
- `jti` は 32 バイト（256 ビット）の乱数である。
  受け取る側はリプレイの拒否には使わないが（ID-JAG draft §4.4.3 の再提示を許すため）、グラントごとの追跡やログの突き合わせに使える。
- `iat` は発行時刻（`now`、既定は現在時刻）、`exp` はそれに `lifetimeSeconds` を足した時刻である。
- `scope` は、空の配列のときはクレーム自体を入れない（ID-JAG draft §3.1 の OPTIONAL）。
- `resource`、`auth_time`、`acr`、`amr`、`act` は、値があるときだけ入れる。

@throws {RangeError} `lifetimeSeconds` が正の整数でないとき（設定の誤り）
@spec ID-JAG draft §3.1

## createIdJagJwt

クレームに署名し、ID-JAG の JWT にして返す。

JOSE ヘッダーは `{ alg: 'RS256', typ: 'oauth-id-jag+jwt', kid }` である。
`typ` は、受け取る側が必ず検証する項目（ID-JAG draft §4.4.1、RFC 8725 §3.11）なので、必ず付ける。
`kid` を入れるのは、受け取る側が IdP の JWKS から鍵を一つに決められるようにするためである。

@spec ID-JAG draft §4.4.1
@spec RFC 8725 §3.11

## buildIdJagIssuanceResponse

発行した ID-JAG の成功レスポンスのボディを返す。

`access_token` に ID-JAG を入れ、`issued_token_type` は ID-JAG の種類（`urn:ietf:params:oauth:token-type:id-jag`）にする。
発行するのはアクセストークンではないので、`token_type` は常に `N_A` にする。

`scope` は、ID-JAG draft では要求と同じなら省略してよい（OPTIONAL）が、同じかどうかを判定する場合分けを避けるために常に入れる（トークン交換の機能と同じ設計上の判断）。
`scope` なしで発行したときは、空文字列になる。
`refresh_token` は返さない（ID-JAG draft §4.3.4 の SHOULD NOT）。

@spec RFC 8693 §2.2.1
@spec ID-JAG draft §4.3.4

## processIdJagIssuanceRequest

リクエストを検証して ID-JAG を発行し、ボディを返す。

クライアントの確認、パラメータの検証、`subject_token` の検証（ID トークンかリフレッシュトークン）、`actor_token` の検証（あるとき）、`audience` と `scope` の検証、クレームの組み立て、署名、レスポンスの組み立てを、この順に行う。
それぞれ、このファイルのほかの関数を呼ぶだけである。
リフレッシュトークンの `subject_token` は `refreshTokenResolver` が渡されているときだけ、`actor_token` は `allowActorTokens` が true のときだけ受け付ける。

ID-JAG はストアに保存しない。
署名付きで内容が完結したグラントであり、受け取る側が署名と `exp` で検証するためである。

@throws {IdJagError} どれかの検証に失敗したとき
@throws {RangeError} `lifetimeSeconds` が正の整数でないとき
@spec ID-JAG draft §4.3

[^13]: クライアントが ID-JAG を要求できるかを、最初に確かめる。要求できないクライアントには、`subject_token` が有効であるかどうかも判定させず、トークンの状態を推測する手がかりを与えない。
[^14]: `actor_token`（この機能の拡張）は、サブジェクトを検証した後に検証する。`act` は誰がサブジェクトの代理として振る舞うかの記録であり、アクターがいても `sub` は変わらない（RFC 8693 §4.1）。トークンの種類によらず、同じリゾルバを通す。

## optional

前後の空白を除いた値か、`undefined` を返す。

`value` が `undefined` のときと、前後の空白を除くと空文字列になるときは、`undefined`（指定なし）を返す。

## invalidSubjectToken

`subject_token` が無効だというエラーを作って返す。

`invalid_request` の {@link IdJagError} を作り、投げずに返す。
説明（`error_description`）は常に固定の {@link SUBJECT_TOKEN_INVALID_DESCRIPTION} で、無効な理由を含まない。

@spec RFC 8693 §2.2.2

## isTokenError

例外が `TokenError` なら true を返す。

core から写した `TokenError` の例外と、`name` が `'TokenError'` の例外を `TokenError` とみなす。
生成コードのリゾルバが投げる core の `TokenError` は、写したクラスとは別のクラスなので、`instanceof` では判定できない。
experimental は core を import しないので、core の `TokenError` が付ける `name` で判定する。
こうすると、リゾルバが core の `TokenError` を投げたときも、写した関数が投げたときと同じく `invalid_request` で拒否できる（RFC 8693 §2.2.2）。

@spec RFC 8693 §2.2.2

## splitScope

`scope` の文字列を値の配列に分けて返す。

空白（タブや改行を含む）で区切り、空の要素を除き、重複は最初に現れた順で一つずつ残す。
`scope` が `undefined` なら、空の配列を返す。

## isAbsoluteUriWithoutFragment

フラグメントのない絶対 URI なら true を返す。

`#` を含む値と、`URL` として解析できない値には false を返す。
クエリは含んでもよい。
`resource` はフラグメントのない絶対 URI（RFC 3986 §4.3）でなければならないという、RFC 8707 §2 の規則を確かめるために使う。

@spec RFC 8707 §2
@spec RFC 3986 §4.3

## base64UrlFromBytes

バイト列をパディングなしの base64url にして返す。

## base64UrlFromJson

オブジェクトを JSON にし、base64url にして返す。

JSON 文字列を UTF-8 のバイト列にしてから、パディングなしの base64url にする。
