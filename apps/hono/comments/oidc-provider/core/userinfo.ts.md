## AccessTokenResolver.findAccessToken

アクセストークンの情報を返す（なければ `null`）。

## UserClaimsResolver.findUserClaims

エンドユーザーのクレームを返す（なければ `null`）。

## filterClaimsByScope

スコープで許されたクレームだけを返す。

`sub` は常に入れ、それ以外は `scopes` の各スコープに対応するクレーム（{@link SCOPE_CLAIMS_MAP}、OIDC Core 1.0 §5.4）のうち、値が `undefined` でも `null` でもないものだけを入れる。
対応するクレームがないスコープ（`openid` など）は無視する。

@spec OIDC Core 1.0 §5.4

[^1]: スコープごとに、対応するクレームのうち値があるものを加える。

## getRequestedClaimNames

`claims.userinfo` で要求されたクレームの名前を返す。

`claimsParameter` か `claims.userinfo` がなければ空の配列を返す。
キーの名前は RP が自由に指定できるので、戻り値は `keyof UserClaims` ではなく、ただの文字列の配列である。
読み出してよい名前かどうかは、呼び出し側が許可リストで判定する（{@link applyRequestedClaims}）。

## deepEqual

二つの JSON の値が深く等しければ true を返す。

`claims` パラメータの `value` と `values` は JSON の値であり（OIDC Core 1.0 §5.5.1）、`address` のようなオブジェクトのクレームは、メンバーの値で比べる必要がある。
値の種類ごとの比べ方は次のとおりである:
- プリミティブは `===` で比べる（ただし、両方が `NaN` なら等しいとする）。
- 配列は、要素の数が同じで、各要素が深く等しければ等しいとする。
- オブジェクトは、キーの集合が同じで、各キーの値が深く等しければ等しいとする（キーの順序は問わない）。
- 配列とオブジェクトは、等しいとしない。

@spec OIDC Core 1.0 §5.5.1

[^2]: 数値どうしは、両方が `NaN` のときだけ等しいとする（`NaN === NaN` は false になるため）。

## matchesRequestedClaimValue

クレームの値が要求の条件に合えば true を返す。

`entry` は、`claims` パラメータで個別に要求されたクレームの指定である（OIDC Core 1.0 §5.5.1）。
- `entry` が `null`（値の条件なし）なら true を返す。
- `value` があれば、`values` は見ずに、実際の値が `value` と深く等しいときだけ true を返す。
- `values` が配列なら、実際の値が `values` のどれかと深く等しいときだけ true を返す。
- どちらもないとき（`essential` だけのときなど）は、値の条件がないので true を返す。

等しいかどうかは `deepEqual()` で判定するので、`address` のようなオブジェクトのクレームも、メンバーの値で比べる。

@spec OIDC Core 1.0 §5.5.1

## resolveUserInfoAccessToken

提示されたアクセストークンの保存済みの情報を返す。

UserInfo のリクエストには、`Bearer` のアクセストークンが付いている（OIDC Core 1.0 §5.3.1）。
トークンがないとき（空文字列を含む）と、`accessTokenResolver.findAccessToken()` がトークンを返さないときは、`UserInfoError`（`invalid_token`、ステータスコード 401）を投げる。
有効期限、スコープ、オーディエンスは、ここでは確かめない。

@spec OIDC Core 1.0 §5.3.1
@throws {UserInfoError} `invalid_token`: トークンがないとき、またはストアに見つからないとき

## validateUserInfoTokenExpiration

有効期限に達したアクセストークンを拒否する。

`expiresAt` が `now` 以下なら、`UserInfoError`（`invalid_token`、ステータスコード 401）を投げる。
`expiresAt` と `now` が等しいときも期限切れとして拒否する（RFC 7519 §4.1.4 の `exp` と同じ境界）。
イントロスペクション（{@link isIntrospectionTokenActive}）とリフレッシュトークンの判定も `expiresAt <= now` を期限切れとするので、同じトークンへの答えがそろう。
期限切れのトークンには `invalid_token` で応答する（RFC 6750 §3.1）。

@spec RFC 6750 §3.1
@throws {UserInfoError} `invalid_token`: 有効期限を過ぎているとき

## validateUserInfoScope

`openid` スコープのないアクセストークンを拒否する。

トークンのスコープに `openid` がなければ、`UserInfoError`（`insufficient_scope`、ステータスコード 403）を投げる。
UserInfo エンドポイントは、`openid` スコープを持つアクセストークンでしか使えない（OIDC Core 1.0 §5.3.1）。

@spec OIDC Core 1.0 §5.3.1
@throws {UserInfoError} `insufficient_scope`: スコープに `openid` がないとき

## validateUserInfoAudience

オーディエンスが合わないアクセストークンを拒否する。

`expectedAudience`（UserInfo エンドポイント自身を示す値）を渡したときは、トークンの `audience`（`aud`）にその値がなければ `UserInfoError`（`invalid_token`）を投げる。
`audience` が保存されていないトークンも拒否する。
`expectedAudience` が `undefined` なら何も確かめない。

この検証で、`resource` パラメータ（RFC 8707）で別のリソース向けに発行されたアクセストークンを使って、UserInfo から個人情報を取得する攻撃を防ぐ。
生成された OP は、JWT か不透明な文字列かを問わず、すべてのアクセストークンに UserInfo エンドポイントを含む `aud` を保存するので、`aud` が保存されていないトークンはこの OP が発行したものではない。
そのため、不透明なトークンでも `aud` がなければ拒否する。

@spec RFC 9068 §4
@throws {UserInfoError} `invalid_token`: `aud` がないとき、または `aud` に `expectedAudience` が含まれないとき

## resolveUserInfoClaims

アクセストークンのサブジェクトのクレームを返す。

`userClaimsResolver.findUserClaims()` にトークンの `sub` を渡し、返されたクレームをスコープで絞らずに返す。
ユーザーが見つからなければ、`UserInfoError`（`invalid_token`）を投げる。

@throws {UserInfoError} `invalid_token`: トークンのサブジェクトのユーザーが見つからないとき

## applyRequestedClaims

個別に要求されたクレームをレスポンスに加えて返す。

スコープで絞ったレスポンス（{@link filterClaimsByScope} の結果）に、`claims` パラメータの `userinfo` メンバーで個別に要求されたクレームを重ねる（OIDC Core 1.0 §5.5）。
`value` か `values` が指定されたクレームは、実際の値が一致するときだけ加え、一致しなければエラーにせずに省く。
`sub` はアクセストークンのサブジェクトで決まっているので、上書きしない。

読み出すのは、許可リスト（`allowedClaimNames`、既定値は {@link DEFAULT_REQUESTABLE_CLAIMS}）にある名前のクレームだけである。
`claims` のキーの名前は RP が自由に指定できるので、確かめずに読むと、リゾルバが返した余分なフィールド（データベースの行など）が、スコープによる制限を通らずに開示されてしまう。
許可リストにないクレームも、エラーにせずに省く（OIDC Core 1.0 §5.5.1 は、要求されたクレームを返せないときにエラーを返すことを禁じている）。
オブジェクト自身が持つプロパティだけを読み、プロトタイプチェーン上のプロパティ（ゲッターを持つクラスのインスタンスをリゾルバが返したときのゲッターなど）は読まない。

渡されたレスポンスは変更せず、新しいオブジェクトを返す。

@spec OIDC Core 1.0 §5.5
@spec OIDC Core 1.0 §5.5.1

[^3]: エンドユーザーのクレームのオブジェクト自身が持つプロパティだけを読み、継承したプロパティ（`constructor`、`toString` など）は読まない。

## generateUserInfoJwt

UserInfo レスポンスに署名した JWT を返す。

ペイロードは、`userInfoResponse` のクレームに、`iss`（`issuer`）、`aud`（`audience`）、`iat`（現在のエポック秒）、`exp`（`iat` に `expiresIn` を足した値、`expiresIn` の既定値は 3600 秒）を加えたものである。
レスポンスに同じ名前のクレームがあっても、これらの値で上書きする。
ヘッダーの `alg` は `privateKey` のアルゴリズムから決め、`typ` は `JWT` にし、`kid` は `keyId` が空でないときだけ付ける。
RSASSA-PKCS1-v1_5 と ECDSA 以外の鍵には `Error` を投げる。

クライアントが署名したレスポンスを求めているか（`userinfo_signed_response_alg`）は、クライアントのメタデータを扱う側が判定する。
呼び出し側は、署名したレスポンスが必要なときだけこの関数を呼べばよい。

@spec OIDC Core 1.0 §5.3.2
@throws {Error} 秘密鍵のアルゴリズムが RSASSA-PKCS1-v1_5 でも ECDSA でもないとき
