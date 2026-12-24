## TokenExchangeRequestContext.now

現在時刻。テストと決定的な期限計算のために注入できる

## authorizeTokenExchangeClient

トークン交換を許されないクライアントなら例外を投げる。

クライアントの `grantTypes` にトークン交換のグラントタイプ（`urn:ietf:params:oauth:grant-type:token-exchange`）がないとき、またはパブリッククライアントのときに、`unauthorized_client` の {@link TokenExchangeError} を投げる。

パブリッククライアントを拒否するのは、この機能の設計上の判断である。
RFC 8693 §2.1 は、クライアント認証を省くと、盗まれたトークンを持つ誰もが、STS（トークンを交換するサーバー）を通してそのトークンを別のトークンに交換できてしまうと注意している。
この機能は、その注意を、パブリッククライアントを拒否するところまで強めている。

@throws {TokenExchangeError} `unauthorized_client`: トークン交換のグラントタイプが登録されていないとき、またはパブリッククライアントのとき
@spec RFC 8693 §2.1

[^1]: `grantTypes` が登録されていなければ、`['authorization_code']` として扱う（OIDC Dynamic Client Registration 1.0 §2、RFC 7591 §2）。そのため、トークン交換を使えるのは、トークン交換のグラントタイプを明示的に登録したクライアントだけである。

## parseTokenExchangeParams

トークン交換のパラメータを検証し、必要な値を返す。

次のどれかに当てはまるときは、`invalid_request` の {@link TokenExchangeError} を投げる（RFC 8693 §2.1）。
- `subject_token` か `subject_token_type` がない。
- `subject_token_type`、`requested_token_type`、`actor_token_type` に、アクセストークン（`urn:ietf:params:oauth:token-type:access_token`）以外の種類が指定されている。
- `resource` が、フラグメントのない絶対 URI でない。
- `actor_token` があるのに `actor_token_type` がない、または `actor_token` がないのに `actor_token_type` がある。

パラメータの値は前後の空白を取り除いて使い、空文字列や空白だけの値は、送られなかったものとして扱う。
フォームの空欄が、知らないうちに対象や `scope` の指定として扱われないようにするためである。

@throws {TokenExchangeError} `invalid_request`: 上のどれかに当てはまるとき
@spec RFC 8693 §2.1

[^2]: `requested_token_type` は任意（OPTIONAL）で、アクセストークン以外が指定されたら拒否する（RFC 8693 §2.1）。省略されたときに何を発行するかは認可サーバーが決めてよく、この機能は常にアクセストークンを発行する。
[^3]: `resource` がフラグメントのない絶対 URI でなければ、`invalid_request` を投げる（RFC 8693 §2.1。クエリは含んでもよい）。構文の誤りは RFC 6749 §5.2 の `invalid_request` にし、`invalid_target` は「その対象には発行しない」という方針による拒否だけに使う（この機能の設計上の判断）。
[^4]: 委譲（`actor_token` あり）のパラメータを検証する。`actor_token_type` は、`actor_token` があるときは必須（REQUIRED）で、ないときは含めてはならない（MUST NOT、RFC 8693 §2.1）。

## resolveSubjectToken

`subject_token` を検証し、そのトークンの情報を返す。

`subject_token` をアクセストークンのストアから取り出し、見つからない（存在しないか失効済み）、期限切れ、`nbf` が未来のときは、`invalid_request` の {@link TokenExchangeError} を投げる。
この機能が受け付けるのはこの OP が発行したアクセストークンだけなので、ストアに保存された情報の検証で、指定された種類のトークンに合った検証を求める RFC 8693 §2.1 の要求（MUST）を満たす。

失敗の理由は、レスポンスから区別できない（説明は {@link SUBJECT_TOKEN_INVALID_DESCRIPTION} で固定）。
エラーコードが `invalid_grant` でなく `invalid_request` なのは、RFC 8693 §2.2.2 がそう定めているためである。

@throws {TokenExchangeError} `invalid_request`: トークンが見つからない、期限切れ、`nbf` が未来のとき
@spec RFC 8693 §2.1
@spec RFC 8693 §2.2.2

## resolveActorToken

`actor_token` を検証し、そのトークンの情報を返す。

委譲（`actor_token` があるとき）にだけ使う。
検証の内容は {@link resolveSubjectToken} と同じで、この OP が発行したアクセストークンがストアにあり、期限切れでなく、`nbf` が未来でないことを確かめる。

`actor_token` で確かめるのは、交換を要求した時点でアクターが実在し、有効なトークンを持っていることである。
交換で発行するトークンの有効期間は、`actor_token` に連動しない（{@link computeExchangedTokenLifetime}）。

失敗の理由は、レスポンスから区別できない（説明は {@link ACTOR_TOKEN_INVALID_DESCRIPTION} で固定）。

@throws {TokenExchangeError} `invalid_request`: トークンが見つからない、期限切れ、`nbf` が未来のとき
@spec RFC 8693 §2.1

## composeActClaim

アクターの `sub` から `act` クレームの値を作って返す。

委譲（`actor_token` があるとき）にだけ使う。
一番外側の `sub` には、今回のアクター（`actorSub`）を入れる。
`subject_token` がすでに `act` を持つとき（そのトークン自体が委譲で発行されたとき）は、その委譲の連鎖を `act` の中に入れ子にして残す。
これで、一番外側が現在のアクター、一番内側が最も古いアクターになるという RFC 8693 §4.1 の規則を満たす。

@spec RFC 8693 §4.1

## validateExchangeScope

要求された `scope` を検証し、交換後の `scope` を返す。

要求された値がすべて `subject_token` の `scope` に含まれていれば、要求された値（重複を除いたもの）を返す。
一つでも含まれなければ `invalid_scope` の {@link TokenExchangeError} を投げ、交換による権限の拡大を防ぐ。
`scope` が省略されたときや空白だけのときは、`subject_token` の `scope` をそのまま返す。

@throws {TokenExchangeError} `invalid_scope`: `subject_token` の `scope` にない値を要求したとき

## resolveExchangeTarget

`audience` と `resource` を許可リストで検証して返す。

指定された `audience` と `resource`（片方だけでもよい）が、すべて許可リスト（`allowedTargets`）にあれば、重複を除いた配列で返す。
一つでもなければ、`invalid_target` の {@link TokenExchangeError} を投げる。

返す値は最終的な `aud` ではなく、生成されたコードが core の `buildAccessTokenAudience()` の `requested` に渡す値である。
UserInfo エンドポイントを必ず含めること、重複の除去、空のときに `issuer` を使うことは、ほかのトークンの発行と同じく、その関数に任せる。

`audience` と `resource` がどちらも省略されたときは、`subject_token` のオーディエンス（`subjectAudience`）をそのまま返す（ないときは `undefined`）。
対象を変えずに、`scope` を狭めるか有効期間を短くするだけの交換として扱うためで、対象が無制限になるわけではない。

@throws {TokenExchangeError} `invalid_target`: 指定された対象が許可リストにないとき

[^5]: `error_description` は固定の文言にし、`allowedTargets` の内容や、どこまで一致したかを返さない。

## computeExchangedTokenLifetime

交換で発行するトークンの有効期間（秒）を返す。

有効期間は、設定の有効期間（`configuredExpiresIn`）と、`subject_token` の残りの秒数の、小さいほうである。
交換を何度つないでも、発行するトークンの有効期限は `subject_token` の有効期限を超えないので、交換を繰り返してトークンを使える期間を延ばし続けることはできない。

残りの秒数は `subjectExpiresAt - floor(now / 1000)` で計算する。
`expiresAt` は整数の秒であり、同じ `now` で {@link resolveSubjectToken} を通っていれば `subjectExpiresAt` は現在の秒より大きいので、残りの秒数は 1 以上になり、`expires_in: 0` のトークンは発行されない。
残りの秒数が 0 以下のときは、`subject_token` が無効であるとして `invalid_request` を投げる。

@throws {TokenExchangeError} `invalid_request`: `subject_token` の残りの有効期間がないとき（防御のための確認）
@throws {RangeError} `configuredExpiresIn` が正の整数でないとき（設定の誤り）

[^6]: 同じ `now` で `resolveSubjectToken()` を先に通っていれば、ここには来ない。この関数が単独で呼ばれたときのための防御である。

## buildTokenExchangeResponse

トークン交換の成功レスポンスのボディを返す。

`issued_token_type` はアクセストークンの種類（`urn:ietf:params:oauth:token-type:access_token`）、`token_type` は `Bearer` にし、`scope` は値を空白でつないだ文字列にする。

@spec RFC 8693 §2.2.1

## processTokenExchangeRequest

トークン交換を検証し、発行に必要な値を返す。

クライアントの確認、パラメータの検証、`subject_token` の検証、`actor_token` の検証と `act` クレームの組み立て（委譲のとき）、`scope` の検証、対象の検証、有効期間の計算を、この順に行う。
それぞれ、このファイルのほかの関数を呼ぶだけである。
返す値の `subject` と `grantId` は `subject_token` から引き継ぎ、`clientId` は交換を要求したクライアントの値にする。

トークンの発行、保存、レスポンスの組み立ては行わない。
呼び出し側が、返した値を core の発行の処理と組み合わせる。

@throws {TokenExchangeError} どれかの検証に失敗したとき
@throws {RangeError} `configuredExpiresIn` が正の整数でないとき
@spec RFC 8693 §2.1

[^7]: クライアントがトークン交換を許されているかを、最初に確かめる。許されていないクライアントには、`subject_token` が有効であるかどうかも判定させず、トークンの状態を推測する手がかりを与えない。
[^8]: 委譲（`actor_token` あり）のときは、`actor_token` を検証して `act` クレームの値を組み立てる（RFC 8693 §4.1）。`subject_token` 自体が委譲で発行されていれば、その `act` の連鎖を入れ子にして引き継ぐ。

## optional

前後の空白を除いた値か、`undefined` を返す。

`value` が `undefined` のときと、前後の空白を除くと空文字列になるときは、`undefined`（指定なし）を返す。

## splitScope

`scope` の文字列を値の配列に分けて返す。

空白（タブや改行を含む）で区切り、空の要素を除き、重複は最初に現れた順で一つずつ残す。
`scope` が `undefined` なら、空の配列を返す。

## toEpochSeconds

時刻をエポック秒（小数点以下は切り捨て）にして返す。

`now` を省略したときは、現在時刻を使う。

## invalidSubjectToken

`subject_token` が無効だというエラーを作って返す。

`invalid_request` の {@link TokenExchangeError} を作り、投げずに返す。
説明（`error_description`）は常に固定の {@link SUBJECT_TOKEN_INVALID_DESCRIPTION} で、無効な理由を含まない。

@spec RFC 8693 §2.2.2

## invalidActorToken

`actor_token` が無効だというエラーを作って返す。

`invalid_request` の {@link TokenExchangeError} を作り、投げずに返す。
説明（`error_description`）は常に固定の {@link ACTOR_TOKEN_INVALID_DESCRIPTION} で、無効な理由を含まない。

@spec RFC 8693 §2.2.2

## resolveExchangeToken

トークンをストアから取り出して検証し、その情報を返す。

`subject_token` と `actor_token` の検証で共通に使う。
トークンが見つからない（存在しないか失効済み）、期限切れ、`nbf` が未来のときは、`invalidToken()` が作ったエラーを投げる。

RFC 8693 §2.1 は、認可サーバーが、指定された種類のトークンに合った検証をすることを求めている（MUST）。
この機能が受け付けるのはこの OP が発行したアクセストークンだけなので、ストアに保存された情報の検証（存在、有効期限、`nbf`）でこれを満たす。

@throws {TokenExchangeError} `invalidToken()` が作ったエラー: トークンが見つからない、期限切れ、`nbf` が未来のとき
@spec RFC 8693 §2.1

[^9]: 存在しないトークンにも、失効したトークンにも、リゾルバは `null` を返す。

## isAbsoluteUriWithoutFragment

フラグメントのない絶対 URI なら true を返す。

`#` を含む値と、`URL` として解析できない値には false を返す。
クエリは含んでもよい。
`resource` はフラグメントのない絶対 URI（RFC 3986 §4.3）でなければならないという、RFC 8693 §2.1 の規則を確かめるために使う。

@spec RFC 8693 §2.1
@spec RFC 3986 §4.3

[^10]: スキームがあることを、念のため明示的に確かめる。`URL` は基準の URL なしでは相対参照を解析できずに例外を投げるので、ここに来た値はスキームを持つ絶対 URI である。
