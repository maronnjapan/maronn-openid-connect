---
title: "ログアウトトークンの claim と署名"
description: バックチャネルでログアウトを知らせるときに、OP がログアウトトークンに必ず入れる claim と、入れない claim と、署名に使う鍵を決めるケース。
status: implemented
assessment: spec-defined
specs:
  - OIDC Back-Channel Logout 1.0 §2.4
  - OIDC Core 1.0 §2
  - OIDC Back-Channel Logout 1.0 §2.6
focus: [ backchannel ]
tests:
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token-claims.test.ts › buildLogoutTokenClaims › Required claims › should return every required claim with the event and both sub and sid'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token-claims.test.ts › buildLogoutTokenClaims › Required claims › should never return a nonce claim'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token-claims.test.ts › buildLogoutTokenClaims › Subject and session › should reject a token with neither sub nor sid'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › signLogoutToken › should sign the claims of a Logout Token with sub and sid and without a nonce'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › signLogoutToken › should sign with the given %s key, with typ logout+jwt and the kid of the key'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › signLogoutToken › should give every token a new jti'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › selectLogoutTokenSigningKey › should select the RS256 key for a client that registered no ID Token signing alg'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › selectLogoutTokenSigningKey › should select the key of the id_token_signed_response_alg of the client'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › selectLogoutTokenSigningKey › should select the key of requiredResponseSigningAlg for a client that registered no alg'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/logout-token.test.ts › selectLogoutTokenSigningKey › should throw when the alg of the client differs from requiredResponseSigningAlg, or no key has the alg'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should POST one Logout Token to each client of the session that registered a backchannel_logout_uri'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should sign the token of each client with the key of its ID Tokens'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/delivery.test.ts › notifyBackchannelLogout › should log a client it cannot sign a token for and still notify the others'
  - 'apps/hono/src/oidc-provider/features/backchannel-logout/feature.test.ts › backchannelLogout › should tell the clients of the session the logout endpoint ended, with the sid of their ID Tokens'
conformance:
  - oidcc-backchannel-rp-initiated-logout
prs: [320]
---

## このページを読む目的

OP が RP へ送るログアウトトークンに、どの claim を入れ、どの claim を入れず、どの鍵で署名するかを、仕様の条文から辿るためのページです。
ここで扱うのは、仕様が一つに決めている部分だけです。
ヘッダーの `typ`、有効期限の長さ、`sub` と `sid` のどちらを入れるかは、仕様が OP に任せているので、次のケース [ログアウトトークンの typ、有効期限、sub と sid](../logout-token-typ-and-lifetime/) で、人が選んだ案のとおりに決めました。

## 判断してほしいこと

このケースは、仕様どおりと見立てたので、合意を待たずに実装しました。
次の点を確かめてください。

- `iss`、`aud`、`iat`、`exp`、`jti`、`events` をどのトークンにも入れ、`nonce` を入れないことでよいか。
- `aud` を、ログアウトを知らせるクライアントの `client_id` の文字列一つにすることでよいか。配列にしても条文には反しませんが、ID Token と同じ形にしました。
- `events` のメンバーの値を、空のオブジェクトにすることでよいか。
- `sub` と `sid` の少なくとも一方を必ず入れ、どちらも無いときはトークンを作らないことでよいか。
- そのクライアントに発行する ID Token と同じ鍵で署名し、暗号化しないことでよいか。
- 実装のときに決めた次の点でよいか。設定の `requiredResponseSigningAlg` とクライアントが登録した `id_token_signed_response_alg` が食い違うクライアントと、その `alg` の鍵が無いクライアントには、ログアウトトークンを送らず、ログに残します。トークンエンドポイントは、どちらのクライアントにも ID Token を発行しないので、ID Token と同じ鍵が無いからです。
- これらについて、仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「RP の backchannel_logout_uri へ logout token を POST する」の箱で、POST する前に、送るトークンを作るところです。
[親の実装方針](../) の「署名の鍵を、ID Token と同じ規則で選ぶ」で示す `selectLogoutTokenSigningKey()` と、「ログアウトトークンを署名する」で示す `signLogoutToken()` から出てきた検討です。
`selectLogoutTokenSigningKey()` は、クライアントの ID Token の署名鍵を、トークンエンドポイントと同じ規則で選びます。
`signLogoutToken()` は、同じ機能の `logout-token-claims.ts` の `buildLogoutTokenClaims()` で claim を組み立て、選んだ鍵で署名します。

関わるケースは 2 つあります。
`typ`、有効期限、`sub` と `sid` の選び方は、次のケース [ログアウトトークンの typ、有効期限、sub と sid](../logout-token-typ-and-lifetime/) で扱います。
作ったトークンを、どう送り、届かないときにどうするかは、[ログアウトリクエストの送り方](../logout-request-delivery/) で扱います。

## したこと

OP は、ログアウトのエンドポイントでセッションを終えたときに、`backchannel_logout_uri` を登録したクライアントごとに、ログアウトトークンを一つ作るようになりました。
トークンには、次の claim を必ず入れます。

- `iss`：OP の Issuer Identifier（設定の `issuer`）
- `aud`：ログアウトを知らせるクライアントの `client_id` の文字列
- `iat`：トークンを作った時刻（秒）。一度のログアウトで作るトークンは、すべて同じ時刻です。
- `exp`：有効期限（秒）。長さは、次のケースで決めました。
- `jti`：32 バイトの乱数を base64url で表した値。トークンごとに作り直します。
- `events`：`http://schemas.openid.net/event/backchannel-logout` をメンバーに持つオブジェクト。メンバーの値は空のオブジェクト `{}` です。

`sub` と `sid` は、少なくとも一方を入れます。
どちらも渡されなければ、`buildLogoutTokenClaims()` が `TypeError` を投げるので、トークンは作られません。
次のケースで選ばれた案 A のとおり、OP は両方を渡します。
`nonce` と、上に挙げていない claim は入れません。

署名には、そのクライアントに発行する ID Token と同じ鍵を使います。
鍵は、トークンエンドポイントの `selectTokenSigningKeys()` と同じ規則で、`selectLogoutTokenSigningKey()` が選びます。

- クライアントが `id_token_signed_response_alg` を登録していれば、その `alg` の鍵を選びます。
- 登録していなければ、設定の `requiredResponseSigningAlg` の `alg` の鍵を、その設定も無ければ RS256 の鍵を選びます。
- 設定の `requiredResponseSigningAlg` があり、クライアントが登録した `alg` と食い違うときは、鍵を選ばずに投げます。
- その `alg` の鍵が無いときも投げます。

鍵を選べなかったクライアントには、トークンを送りません。
`notifyBackchannelLogout()` がその失敗を受け、宛先のホストとエラーの名前だけをログに書き、ほかのクライアントへの送信を続けます。
ヘッダーの `alg` は鍵から求め、`kid` には鍵の ID を入れます。
この OP は ID Token を暗号化しないので、ログアウトトークンも暗号化しません。

## 根拠

実装したのは、ログアウトトークンの claim を組み立てて署名する `signLogoutToken()` と、署名の鍵を選ぶ `selectLogoutTokenSigningKey()` です。
これを決めるには、仕様で 5 つのことを確かめる必要がありました。
必ず入れる claim、`aud` に入れる値、`sub` と `sid` の扱い、入れてはならない claim、署名の鍵と `alg` です。

**なぜこの条文を引くか**：ログアウトトークンの claim を定めるのは、Back-Channel Logout 1.0 §2.4 です。
まず、§2.4 の claim の一覧を、`sid` の手前まで引きます。
`sub` の扱いは、後で引く別の文が決めているので、ここでは残りの 6 つの claim を読みます。

> The following Claims are used within the Logout Token:
>
> iss
> REQUIRED.  Issuer Identifier, as specified in Section 2 of
> [OpenID.Core].
>
> sub
> OPTIONAL.  Subject Identifier, as specified in Section 2 of
> [OpenID.Core].
>
> aud
> REQUIRED.  Audience(s), as specified in Section 2 of
> [OpenID.Core].
>
> iat
> REQUIRED.  Issued at time, as specified in Section 2 of
> [OpenID.Core].
>
> exp
> REQUIRED.  Expiration time, as specified in Section 2 of
> [OpenID.Core].
>
> jti
> REQUIRED.  Unique identifier for the token, as specified in
> Section 9 of [OpenID.Core].
>
> events
> REQUIRED.  Claim whose value is a JSON object containing the
> member name "http://schemas.openid.net/event/backchannel-logout".
> This declares that the JWT is a Logout Token.  The corresponding
> member value MUST be a JSON object and SHOULD be the empty JSON
> object "{}".
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：`iss`、`aud`、`iat`、`exp`、`jti`、`events` は必須（REQUIRED）なので、どのトークンにも入れます。
`iss`、`aud`、`iat`、`exp` の意味は、ID Token と同じです。
`events` には `http://schemas.openid.net/event/backchannel-logout` のメンバーを入れ、その値は JSON のオブジェクトでなければならず（MUST）、空のオブジェクトであるべきです（SHOULD）。
SHOULD に従う形は空のオブジェクトの一つだけなので、OP は `{}` を入れます。
`exp` の長さは、この一覧では決まりません。

**なぜこの条文を引くか**：`aud` に入れる値は、§2.4 が名指す OIDC Core 1.0 の、ID Token の `aud` の説明にあります。

> aud
>
> REQUIRED.  Audience(s) that this ID Token is intended for.  It
> MUST contain the OAuth 2.0 "client_id" of the Relying Party as an
> audience value.  It MAY also contain identifiers for other
> audiences.  In the general case, the "aud" value is an array of
> case-sensitive strings.  In the common special case when there is
> one audience, the "aud" value MAY be a single case-sensitive
> string.
>
> — OIDC Core 1.0 §2

**この条文から決まること**：`aud` には、RP の `client_id` を必ず入れます（MUST）。
受け取る相手が一つなら、文字列一つにしてもよい（MAY）とされています。
ログアウトトークンは、知らせるクライアントごとに作るので、受け取る相手はそのクライアントだけです。
そこで、`aud` はそのクライアントの `client_id` の文字列一つにします。
OP の ID Token も、受け取る相手がクライアントだけのときは、core の `buildIdTokenAudience()` で `aud` を文字列にしています。

**なぜこの条文を引くか**：`sub` と `sid` をどう入れるかは、同じ §2.4 の、claim の一覧の後の文が決めています。

> A Logout Token MUST contain either a "sub" or a "sid" Claim, and MAY
> contain both.  If a "sid" Claim is not present, the intent is that
> all sessions at the RP for the End-User identified by the "iss" and
> "sub" Claims be logged out.
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：`sub` と `sid` の少なくとも一方は必ず入れます（MUST）。
そのため、どちらも無いトークンは作りません。
両方を入れてもよい（MAY）ので、どちらを入れるかには選ぶ余地があり、次のケースで選びました。

**なぜこの条文を引くか**：入れてはならない claim も、同じ §2.4 にあります。
ほかの claim を入れてよいかを書いた、その次の段落まで引きます。

> The following Claim MUST NOT be used within the Logout Token:
>
> nonce
> PROHIBITED.  A "nonce" Claim MUST NOT be present.  Its use is
> prohibited to make a Logout Token syntactically invalid if used in
> a forged Authentication Response in place of an ID Token.
>
> Logout Tokens MAY contain other Claims.  Any Claims used that are not
> understood MUST be ignored.
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：`nonce` は入れてはなりません（MUST NOT）。
ログアウトトークンを ID Token の代わりに認可レスポンスへ差し込まれても、受け取った RP が ID Token として受け付けないようにするためです。
ほかの claim は入れてもよい（MAY）とされていますが、OP は、ここまでに挙げた claim のほかは入れません。
入れる理由のある claim が無いからです。

**なぜこの条文を引くか**：署名と暗号化も、同じ §2.4 が定めています。

> A Logout Token MUST be signed and MAY also be encrypted.  The same
> keys are used to sign and encrypt Logout Tokens as are used for ID
> Tokens.  If the Logout Token is encrypted, it SHOULD replicate the
> "iss" (issuer) claim in the JWT Header Parameters, as specified in
> Section 5.3 of [JWT].
>
> — OIDC Back-Channel Logout 1.0 §2.4

**この条文から決まること**：ログアウトトークンには必ず署名します（MUST）。
署名と暗号化には、ID Token と同じ鍵を使います。
暗号化してもよい（MAY）とされていますが、暗号化にも ID Token と同じ鍵を使うので、ID Token を暗号化しないこの OP には、暗号化に使う鍵がありません。
そのため、暗号化しません。

**なぜこの条文を引くか**：同じ鍵のうちどの `alg` で署名するかは、RP がログアウトトークンを検証する手順を書いた §2.6 の 3 番目の手順にあります。
RP が受け付ける `alg` は、OP が署名に使う `alg` そのものなので、この手順を引きます。

> Validate the "alg" (algorithm) Header Parameter in the same way
> it is validated for ID Tokens.  Like ID Tokens, selection of the
> algorithm used is governed by the
> "id_token_signing_alg_values_supported" Discovery parameter and
> the "id_token_signed_response_alg" Registration parameter when
> they are used; otherwise, the value SHOULD be the default of
> "RS256".  Additionally, an "alg" with the value "none" MUST NOT
> be used for Logout Tokens.
>
> — OIDC Back-Channel Logout 1.0 §2.6

**この条文から決まること**：`alg` は、ID Token と同じく、クライアントが登録した `id_token_signed_response_alg` で決まり、登録が無ければ RS256 であるべきです（SHOULD）。
`none` は使ってはなりません（MUST NOT）。
そこで、そのクライアントの ID Token の署名鍵を、ID Token を発行するときと同じ手順で選びます。
トークンエンドポイントが ID Token を発行しないクライアント（設定の `requiredResponseSigningAlg` と登録した `alg` が食い違うか、その `alg` の鍵が無いクライアント）には、ID Token と同じ鍵が無いので、ログアウトトークンを送りません。
core の `signJwt()` は RSA と ECDSA の鍵だけで署名するので、`none` のトークンは作られません。

引いた条文を合わせて読むと、必ず入れる claim、`nonce` を入れないこと、`sub` か `sid` の少なくとも一方を入れること、ID Token と同じ鍵と `alg` で署名することは、仕様が一つに決めていて、選ぶ余地は残りません。
`events` の値は SHOULD ですが、従う形が一つなので、選ぶ余地にはなりません。
暗号化は MAY ですが、ID Token を暗号化しない OP には使う鍵が無いので、これも選べません。
選ぶ余地が残る `typ`、有効期限、`sub` と `sid` のどちらを入れるかは、次のケースで扱います。

## 確かめ方

先頭の `tests` 欄に挙げたテストで確かめています。
Next.js の雛形の同じファイルにはテストが無く、2 つの木のファイルは同じ内容なので、Hono のテストが両方の内容を確かめます。
`logout-token-claims.test.ts` だけは、Next.js の雛形にも同じテストを置きました。

- `backchannel-logout/logout-token-claims.test.ts` の `buildLogoutTokenClaims`：必須の claim と `events` を返すこと、`nonce` を返さないこと、`sub` と `sid` のどちらも無いと `TypeError` を投げることを確かめます。
- `backchannel-logout/logout-token.test.ts` の `signLogoutToken`：トークンの claim が、`iss` が設定の `issuer`、`aud` がクライアント ID の文字列、`iat` が渡した時刻、`jti` が 43 文字の base64url、`events` の値が空のオブジェクトで、`nonce` を持たないことを確かめます。RS256 と ES256 の鍵のそれぞれで、ヘッダーの `alg` が鍵のアルゴリズム、`kid` が鍵 ID であることと、その鍵で署名を検証できることを確かめます。2 回作ると `jti` が違うことも確かめます。
- 同じファイルの `selectLogoutTokenSigningKey`：`alg` を登録していないクライアントに RS256 の鍵を、`id_token_signed_response_alg` を登録したクライアントにその `alg` の鍵を、設定の `requiredResponseSigningAlg` があるときはその `alg` の鍵を選ぶことを確かめます。設定とクライアントの `alg` が食い違うときと、その `alg` の鍵が無いときに投げることも確かめます。
- `backchannel-logout/delivery.test.ts` の `notifyBackchannelLogout`：2 つのクライアントへのトークンの `iss` と `aud` を確かめ、ES256 を登録したクライアントへのトークンが ES256 の鍵で、登録の無いクライアントへのトークンが RS256 の鍵で署名されていることを確かめます。ES256 の鍵が無い OP では、ES256 を登録したクライアントにだけ送らず、ホストとエラーの名前をログに書き、ほかのクライアントへは送ることも確かめます。
- `backchannel-logout/feature.test.ts` の `backchannelLogout`：ログアウトのエンドポイントにリクエストを送り、RP に届いたトークンの `iss` と `aud` を確かめます。

OIDF Conformance Suite の `oidcc-backchannel-rp-initiated-logout` は、通常の認可のフローの後にエンドユーザーをログアウトのエンドポイントへ送り、Suite の `backchannel_logout_uri` に届いたリクエストを検査します。
本文の `logout_token` を取り出し、OP の JWKS で署名を検証します（`ValidateLogoutTokenSignature`）。
`iss` が OP の issuer であること、`aud` がクライアント ID であるか、配列ならそれを含むこと、`iat` が 5 分より先でも 1 日より前でもないこと、`jti` があること、`events` がバックチャネルのログアウトのメンバーを一つだけ持ち、その値が空のオブジェクトであることを確かめます（`ValidateLogoutTokenClaims`）。
`nonce` が無いこと（`CheckLogoutTokenNoNonce`）と、`sub` か `sid` があること（`CheckLogoutTokenHasSubOrSid`）も確かめます。
`exp` の値は確かめません。
2026-12-15 に、実装した OP（サンプル `hono-cloudflare`）で認定計画を手元で走らせると、このモジュールは、6 つの `response_type` のどれでも PASSED になりました。
署名と claim の検査（`ValidateLogoutTokenSignature`、`ValidateLogoutTokenClaims`、`CheckLogoutTokenNoNonce`）も、どの `response_type` でも通りました。
走らせ方と結果は、実装方針 [ログアウトの認定計画を手元と CI で走らせる](../../conformance/) に書きました。
CI では、まだ走らせていません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- PR #320 で、記録を足し、実装した。
- PR #320 で、`buildLogoutTokenClaims()` を `packages/experimental` から同じ機能の `logout-token-claims.ts` へ移したので、その名前と、テストの場所（`tests` 欄と「確かめ方」）を書き換えた。振る舞いは変えていない。
