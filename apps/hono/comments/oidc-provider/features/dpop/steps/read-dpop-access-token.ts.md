## readDpopUserInfoRequest

`Authorization: DPoP` で提示されたアクセストークンを読み、一緒に送られた DPoP proof を検証して、トークンとその鍵の JWK Thumbprint を返す。

`input` はハンドラがリクエストから一度だけ取り出した値（`userInfoRequestOf()`）、`proofInput` は `DPoP` ヘッダーの値とメソッド（`dpopProofOf()`）である。
どのリクエストでも、まず `challenges` に、受け付ける alg（`algs`）を並べた DPoP のチャレンジを足す。
このステップと後のステップの失敗は、Bearer のチャレンジと並べてこのチャレンジを返す（RFC 9449 §7.1 / §7.2）。
Bearer と DPoP の両方でトークンを送ったリクエストは、400 の `invalid_request` で拒否し、どちらのチャレンジにもエラーの情報を入れる（RFC 9449 §7.2 Figure 19）。
両方とは、`Authorization` が二つのスキームを名指す（二つのフィールドを送った）ときと、`Authorization: DPoP` にフォームのボディの `access_token`（Bearer の方法、RFC 6750 §2.2）を添えたときである。

DPoP スキームでなければ（Bearer の提示か、トークンがない）、ほかに何もせずに `dpopAccessToken` と `dpopJkt` が `undefined` の結果を返し、後の Bearer のステップに任せる。
その失敗のエラーの情報は Bearer のチャレンジが伝え、DPoP のチャレンジはエラーなしで並ぶ（RFC 9449 §7.2 Figure 17 / 18）。
DPoP スキームなら、トークンを提示したスキームを DPoP にして、このステップと後のステップの失敗のエラーの情報を DPoP のチャレンジに入れる（RFC 9449 §7.2）。
そのうえで、次を確かめる。
- POST のフォームのボディに空でない `access_token` がない（あれば、`Authorization` の credentials の形によらず、上の両方のスキームでトークンを送ったリクエストとして拒否する。RFC 6750 §2）
- `Authorization` の値がアクセストークンを一つの token68 で持つ（RFC 9449 §7.1）
- `DPoP` ヘッダーがちょうど一つある（RFC 9449 §7.1 / §4.3）
- DPoP proof が正しい（`htm` はリクエストのメソッド、`htu` は issuer の `/userinfo`、`ath` はアクセストークンのハッシュ。RFC 9449 §4.3）
- 設定が保護されたリソースに nonce を求める（`dpopNonceRequiredAtResourceServer`）なら、DPoP proof の `nonce` が、保護されたリソースが `dpopNonceLifetimeSeconds` 秒の間に発行した nonce である（RFC 9449 §9。認可サーバーの nonce は受け付けない）

設定が保護されたリソースに nonce を求めるときは、これらを確かめる前に、保護されたリソースが今発行した nonce を `DPoP-Nonce` ヘッダーでレスポンスに付ける（`provideDpopNonce()` が、ハンドラの持つ `responseHeaders` に書く）。
そのため、DPoP スキームのリクエストへの、ここから後のどのレスポンス（成功も、このステップと後のステップの失敗も）にも、次の DPoP proof に入れる nonce が付く（RFC 9449 §8.2 / §9）。
トークンがその鍵に束縛されていることは、トークンを取得した後のステップ（`verifyDpopUserInfoAccess()`）が確かめる。

@spec RFC 9449 §7.1
@spec RFC 9449 §7.2
@spec RFC 9449 §4.3
@spec RFC 9449 §9
@spec RFC 6750 §2
@throws {UserInfoEndpointError} 401 の `invalid_dpop_proof`: DPoP proof がないか、受け付けないとき
@throws {UserInfoEndpointError} 401 の `use_dpop_nonce`（DPoP のチャレンジにエラーの情報を入れる）: 設定が nonce を求め、DPoP proof の `nonce` が無いか、保護されたリソースが最近発行した nonce でないとき
@throws {UserInfoEndpointError} 400 の `invalid_request`: `Authorization: DPoP` にトークンがないか token68 でないとき
@throws {UserInfoEndpointError} 400 の `invalid_request`（どのチャレンジにもエラーの情報を入れる）: Bearer と DPoP の両方でトークンを送ったとき
@throws {UserInfoEndpointError} ボディを読めないとき（チャレンジの付かない 400 の `invalid_request`）
@throws {Error} 設定の `dpopProofMaxAgeSeconds` か `dpopProofLeewaySeconds` が 0 以上の有限の数でないとき、設定が nonce を求め、秘密が 32 バイトより短いか `dpopNonceLifetimeSeconds` が 0 以上の有限の数でないとき（設定の誤り。500 の `server_error` で応答する）

[^1]: DPoP スキームも受け付けることを、Bearer で提示したリクエストやトークンのないリクエストの失敗にも示す（RFC 9449 §7.2 Figure 17 / 18）。
[^2]: どちらのスキームで認証しようとしたのか決まらない（RFC 9449 §7.2 Figure 19）。
[^3]: DPoP スキームで提示したリクエストの失敗は、DPoP のチャレンジがエラーの情報を伝える（RFC 9449 §7.2）。
[^4]: 設定が保護されたリソースに nonce を求めるなら、このリクエストへのこれから後のどのレスポンスにも、次の DPoP proof に入れる nonce を付ける（RFC 9449 §9 / §8.2）。
[^5]: フォームのボディのトークンは Bearer の方法（RFC 6750 §2.2）なので、DPoP の credentials の形によらず、二つのスキームでトークンを送ったことになる。
[^6]: `DPoP` ヘッダーは一つだけでなければならない（RFC 9449 §4.3）。

## formBodyHasAccessToken

POST のフォームのボディの `access_token` パラメータに、空でない値が一つでもあるかを返す。

メディアタイプが `application/x-www-form-urlencoded` の POST だけを読む。
パラメータを繰り返したボディ（RFC 6750 §3.1 の `invalid_request`）も、値のどれかが空でなければ、二つ目のトークンを送ったとみなす。
ボディは、ハンドラがリクエストから一度だけ取り出した文字列である（`userInfoRequestOf()`）。

@spec RFC 6750 §2.2
@throws {UserInfoEndpointError} ボディを読めなかったとき（チャレンジの付かない 400 の `invalid_request`。Bearer のステップと同じ）
