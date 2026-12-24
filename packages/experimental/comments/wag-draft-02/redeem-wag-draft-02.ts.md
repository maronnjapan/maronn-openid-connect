## parseWagDraft02Params

WAG のトークンリクエストのパラメータを読み、必要な値を返す。

`assertion` がないときは、`invalid_request` の {@link WagDraft02Error} を投げる。
値は前後の空白を取り除いて使い、空文字列や空白だけの値は、送られなかったものとして扱う。
`client_id` は読まない。draft-02 §5 は `client_id` に意味を持たせていない。

@throws {WagDraft02Error} `invalid_request`: `assertion` がないとき
@spec RFC 7523 §2.1
@spec WAG draft-02 §5

## decodeWagDraft02Assertion

アサーションを復号し、`typ` が `oauth-wag+jwt` であることを確かめて返す。

コンパクト形式の JWS として読めないとき、または JOSE ヘッダーの `typ` が `oauth-wag+jwt` でないときは、`invalid_grant` の {@link WagDraft02Error} を投げる。
`typ` は RFC 7515 §4.1.9 の比べ方で比べる（大文字と小文字を区別せず、`application/` の接頭辞を省いた形と同じに扱う）。
署名は検証しない。返す値は、{@link verifyWagDraft02Signature} を通すまで信頼してはならない。

@throws {WagDraft02Error} `invalid_grant`: JWS として読めないとき、または `typ` が `oauth-wag+jwt` でないとき
@spec WAG draft-02 §5.1
@spec WAG draft-02 §6.1
@spec RFC 7515 §4.1.9

## validateWagDraft02Registrations

登録の一覧が、一つのアサーションが二つ以上の登録に一致しない形であることを確かめる。

次のどれかに当たると `Error` を投げる。設定の誤りなので、OAuth のエラーではない（呼び出し側は 500 で応答する）。
- `id` が英数字と `.`、`_`、`-` だけでない、または重複している
- `issuer` が、`https` のスキームで、クエリもフラグメントもない URL でない（draft-02 §5.1）。
  `allowInsecureIssuers` が true のときは `http` も許す（開発用）
- `tenant` の `claim` か `value` が空である
- 同じ `issuer` の登録が二つ以上あるのに、そのすべてが同じ名前のクレームを、互いに違う値で名指ししていない（draft-02 §6.1 の MUST）

@throws {Error} 登録の一覧が上のどれかに当たるとき
@spec WAG draft-02 §6.1
@spec WAG draft-02 §6.3

## matchWagDraft02Registration

アサーションに一致する Workload Identity Provider の登録を返す。

一致するのは、アサーションの `iss` が登録の `issuer` と文字列としてそのまま等しく（RFC 7523 §3 の Simple String Comparison）、登録がクレームを名指ししている（`tenant`）ときは、アサーションがそのクレームを登録した値で持っているときである。
名指ししたクレームがないアサーションと、別の値を持つアサーションは、その登録に一致しない（draft-02 §6.3）。

一致する登録がなければ、`invalid_grant` の {@link WagDraft02Error} を投げる。対処すべき側は認可サーバーの管理者である（draft-02 §7）。
{@link validateWagDraft02Registrations} を通った一覧では、二つ以上の登録に一致することはない。一致したときは、設定の誤りとして `Error` を投げる。

@throws {WagDraft02Error} `invalid_grant`: `iss` がないとき（対処すべき側はプラットフォーム）、一致する登録がないとき（対処すべき側は管理者）
@throws {Error} 二つ以上の登録に一致したとき
@spec WAG draft-02 §6.1
@spec WAG draft-02 §6.3

## verifyWagDraft02Signature

アサーションの署名を、一致した登録の鍵で検証する。

次のどれかに当たると、`invalid_grant` の {@link WagDraft02Error} を投げる。
- JOSE ヘッダーの `alg` がない、または `none` である
- JOSE ヘッダーに、鍵そのものや鍵の場所（`jwk`、`jku`、`x5c`、`x5u`）がある
- `jwks` のどの鍵でも署名を検証できない

検証に使う鍵は、呼び出し側が、一致した登録の issuer identifier について設定した、または取得した JWK Set（`jwks`）だけである（draft-02 §6.1 の MUST）。
ヘッダーの `kid` は、その中から候補を選ぶためにだけ使う。`kid` がなければ、すべての鍵を候補にする。
鍵は、ヘッダーの `alg` で使ってよい鍵だけを使う（core から写した `importJwkForJwsVerification()`、RFC 8725 §3.1）。

@throws {WagDraft02Error} `invalid_grant`: 上のどれかに当たるとき
@spec WAG draft-02 §6.1
@spec RFC 8725 §3.1

## validateWagDraft02Claims

アサーションのクレームを検証して返す。

次のどれかに当たると、`invalid_grant` の {@link WagDraft02Error} を投げる。
- `iss`、`sub`、`jti` が、空でない文字列でない
- `aud` が、`audiences`（この認可サーバーの issuer identifier と、受け付けるならトークンエンドポイントの URL）のどれかと一致する一つの値でない。
  文字列か、要素が一つの配列を受け付け、要素が二つ以上の配列は拒否する（draft-02 §5.1 の「single value」）
- `exp`、`iat` が数値でない、`exp` を過ぎている、`iat` が未来である、`nbf` があるのにその時刻になっていない。
  時刻のずれは {@link WAG_DRAFT_02_CLOCK_SKEW_SEC} 秒まで許す
- `scope` があるのに文字列でない

`nickname` は読まない。表示のためだけの値で、検証にも認可にも使わない（draft-02 §5.1、§10）。
`jti` は、あることだけを確かめる。受け付けた `jti` を覚えて再提示を拒否することは、呼び出し側に任せる（draft-02 §9）。

@throws {WagDraft02Error} `invalid_grant`: 上のどれかに当たるとき
@spec WAG draft-02 §5.1
@spec RFC 7523 §3

## omitWagDraft02Nickname

アサーションのクレームから `nickname` を取り除いて返す。

登録の方針（`permissions`）には、この関数の返す値を渡す。
`nickname` は、プラットフォームで自由に書ける表示用の値で、一意でなく、変わり得て、ほかの Agent や人を装える。
認可の判断にも、識別子としても使ってはならない（draft-02 §10 の MUST NOT）ので、方針の入力に入れない。

@spec WAG draft-02 §6.2
@spec WAG draft-02 §10

## resolveWagDraft02Resource

発行するアクセストークンのリソースを決めて返す。

`resource` パラメータ（RFC 8707）がないときと、方針が許可したリソース（`permitted`）にないときは、`invalid_target` の {@link WagDraft02Error} を投げる。
`resource` がないリクエストを拒否するのは、draft-02 §5 が認めている扱い（MAY）である。アクセストークンの `aud` を一つのリソースに絞るために選んでいる。
リソースは文字列としてそのまま比べる。

@throws {WagDraft02Error} `invalid_target`: `resource` がないとき（対処すべき側はプラットフォーム）、許可していないリソースのとき（対処すべき側は管理者）
@spec WAG draft-02 §5
@spec WAG draft-02 §7
@spec RFC 8707 §2

## resolveWagDraft02Scope

発行するアクセストークンのスコープを決めて返す。

アサーションの `scope` クレーム（`asserted`）が、Workload Identity Provider がこのリクエストに主張するスコープである（draft-02 §5.1）。
トークンリクエストの `scope` パラメータ（`requested`）は、その一部に絞るときに使える。
求められたスコープ（`requested` があればその値、なければ `asserted`）のすべてが、方針が許可したスコープ（`permitted`）に含まれれば、その値（重複を除いたもの）を返す。
一部だけを付けて発行することはしない。
どちらにも `scope` がなければ、`undefined`（スコープのないアクセストークン）を返す。

@throws {WagDraft02Error} `invalid_scope`: `requested` に `asserted` にない値があるとき（対処すべき側はプラットフォーム）、方針が許可していない値があるとき（対処すべき側は管理者）
@spec WAG draft-02 §5.1
@spec WAG draft-02 §6.2
@spec WAG draft-02 §7

## resolveWagDraft02ExpiresIn

発行するアクセストークンの有効期間（秒）を返す。

設定の有効期間（`accessTokenExpiresIn`）と、アサーションを受け付けられる残りの時間（`exp` に {@link WAG_DRAFT_02_CLOCK_SKEW_SEC} 秒を足した時刻まで）のうち、短いほうである。
アクセストークンは、アサーションを受け付けられる時刻より後まで有効にならない（draft-02 §5 の SHOULD NOT）。
返す値は 1 秒以上である。

@spec WAG draft-02 §5
@spec RFC 7521 §4.1

## wagDraft02AgentSubject

アクセストークンとそのレコードで Agent を表す値（`<登録の id>:<アサーションの sub>`）を返す。

Agent のレコードは、`sub` だけでなく、Workload Identity Provider と `sub` の組に結び付けなければならない（draft-02 §4 の MUST）。
`sub` は、一致した登録の範囲でだけ解釈する（draft-02 §6.1 の MUST）。
登録の `id` は `:` を含められない（{@link validateWagDraft02Registrations}）ので、最初の `:` で必ず二つに分けられる。

@spec WAG draft-02 §4
@spec WAG draft-02 §6.1

## optional

値の前後の空白を取り除いて返す。

`undefined`、空文字列、空白だけの値は、送られなかったものとして `undefined` を返す。

## splitScope

空白で区切ったスコープの文字列を、値の配列にして返す。

`undefined` と空文字列は、空の配列になる。

@spec RFC 6749 §3.3

## invalidAssertion

アサーションが正しくないことを表す `invalid_grant` のエラーを返す。

対処すべき側はプラットフォームである（draft-02 §7）。

@spec WAG draft-02 §7

## isWagDraft02Typ

`typ` が `oauth-wag+jwt` かどうかを返す。

RFC 7515 §4.1.9 に従い、大文字と小文字を区別せず、`application/` の接頭辞を省いた形と同じに扱う。

@spec RFC 7515 §4.1.9

## isIssuerIdentifier

値が、Workload Identity Provider の issuer identifier の形かどうかを返す。

`https` のスキームで、クエリもフラグメントもない URL である（draft-02 §5.1、RFC 8414 §2）。
`allowInsecure` が true のときは、`http` も許す。

@spec WAG draft-02 §5.1
@spec RFC 8414 §2

## parseBase64UrlJson

base64url の文字列を復号し、JSON のオブジェクトとして返す。

@throws {Error} base64url として復号できないとき、JSON として読めないとき、オブジェクトでないとき

## base64UrlToBytes

base64url の文字列をバイト列にして返す。

@throws {Error} base64url の文字でない文字があるとき

## verifyWithJwk

一つの JWK で署名を検証し、検証できたかどうかを返す。

鍵が `alg` で使えないとき（core から写した `importJwkForJwsVerification()` が拒否する）と、署名が base64url でないときは、例外を投げずに false を返す。
呼び出し側は次の候補の鍵を試す。
ES 系のハッシュ関数は `alg` の末尾の数字から決まる（RFC 7518 §3.4）。

@spec RFC 7518 §3.3 / §3.4
