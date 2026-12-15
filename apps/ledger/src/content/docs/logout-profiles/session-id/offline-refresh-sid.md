---
title: "offline の refresh token で出す ID Token の sid"
description: ログアウトの機能を有効にした OP が、offline_access の refresh token で ID Token を出し直すときに、sid を入れるかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - OIDC Core 1.0 §12.2
  - OIDC Back-Channel Logout 1.0 §2.1
  - OIDC Core 1.0 §11
  - OIDC Back-Channel Logout 1.0 §2.7
focus: [ idtoken ]
tests:
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts › issueIdToken › sid › should leave sid out of the ID Token of an offline_access refresh token'
  - 'apps/hono/src/oidc-provider/endpoints/token/steps/issue-id-token.test.ts › issueIdToken › sid › should put the sid of the session into the ID Token of an online refresh token'
  - 'apps/hono/src/oidc-provider/logged-in-clients.test.ts › idTokenSidOf › should return undefined when the session id is not known'
agreed: { on: 2026-12-15, how: individual, where: chat, timing: before, chose: 案 A }
prs: [320]
---

## このページを読む目的

`offline_access` の refresh token で出し直す ID Token に `sid` を入れるかを決めたページです。
この refresh token は、エンドユーザーがログアウトした後も使えるように、ブラウザのセッションに結び付けずに発行しています。
そのため、出し直す ID Token には、示すセッションがありません。
3 つの案を比べ、人が選んだ案 A のとおりに実装しました。
読むと、実装した扱いと、ほかの案を採らなかった理由が分かります。

## 判断してほしいこと

このケースは、2026-12-15 に会話で問い 4 の後半として尋ね、人が案 A を選びました。
`offline_access` の refresh token で出し直す ID Token には `sid` を入れず、オンラインの refresh token で出し直す ID Token には入れる案で、そのとおりに実装しました。
会話で示したのは案 A で、案 B と案 C は、比べるためにこの記録で足した案です。
このケースで、人に判断してほしいことは残っていません。

## いま見ているところ

図の「ID Token を発行する」の箱のうち、トークンエンドポイントで refresh token に対して ID Token を出し直すところです。
親の実装方針 [ID Token に sid を入れる](../) の「トークンエンドポイントで sid を入れた」で示した、`issue-id-token` ステップの `idTokenSidOf(validatedRequest.sessionId)` から出てきた検討です。
`idTokenSidOf()` は、機能のどれかがブラウザのセッションをクライアントに示すときに、受け取ったセッション ID から `sid` を計算して返し、セッション ID が `undefined` なら `undefined` を返します。
ステップは、`undefined` が返ったときは、ID Token に `sid` を入れません。

この OP は、refresh token を 2 種類に分けて発行しています。
`decide-refresh-token-issuance` ステップが、`offline_access` を持たないグラントの refresh token をブラウザのセッションに結び付け（オンラインの refresh token）、`offline_access` を持つグラントの refresh token は結び付けません。
オンラインの refresh token はセッションが終わると使えなくなり、`offline_access` の refresh token は使い続けられます。
そのため、`offline_access` の refresh token のグラントでは `validatedRequest.sessionId` が `undefined` になり、`sid` が入りません。
このケースは、それでよいかを決めました。

ほかの ID Token に `sid` を入れることは [ID Token に sid を入れる](../sid-in-id-token/) が、`sid` の値の作り方は [sid の作り方](../sid-derivation/) が決めます。

## したこと

人が選んだ案 A を、次のとおり実装しました。

`offline_access` の refresh token で出し直す ID Token には、`sid` を入れません。
`sid` を入れる条件は、親の実装方針に書いたとおり、ログアウトの機能のどれかがブラウザのセッションをクライアントに示し、検証済みのリクエストにセッション ID があることです。
オンラインの refresh token で出し直す ID Token には、認可コードの ID Token と同じ `sid` が入ります。
refresh token のレコード、core の型、ストアは変えていません。

## 根拠

実装するのは、トークンエンドポイントで、セッション ID があるときだけ `sid` を入れる条件です。
`offline_access` の refresh token はセッション ID を持たないので、この条件では、それで出し直す ID Token に `sid` が入りません。
これを決めるには、次の 3 つを仕様で確かめる必要がありました。

1. refresh token で出し直す ID Token のクレームに、仕様が何を求めているか
2. `offline_access` の refresh token と、エンドユーザーのログインとの関わり
3. セッションを終えたときに、`offline_access` の refresh token をどう扱うか

**なぜこの条文を引くか**：refresh token のリクエストへの応答は、OIDC Core 1.0 §12.2 が定めています。
出し直す ID Token に何を入れるかは、その節の項目の並びにあります。
項目の並びは一つの文なので、最後の項目まで引きます。

> Upon successful validation of the Refresh Token, the response body is
> the Token Response of Section 3.1.3.3 except that it might not
> contain an "id_token".
>
> If an ID Token is returned as a result of a token refresh request,
> the following requirements apply:
>
> o  its "iss" Claim Value MUST be the same as in the ID Token issued
>    when the original authentication occurred,
>
> o  its "sub" Claim Value MUST be the same as in the ID Token issued
>    when the original authentication occurred,
>
> o  its "iat" Claim MUST represent the time that the new ID Token is
>    issued,
>
> o  its "aud" Claim Value MUST be the same as in the ID Token issued
>    when the original authentication occurred,
>
> o  if the ID Token contains an "auth_time" Claim, its value MUST
>    represent the time of the original authentication - not the time
>    that the new ID token is issued,
>
> o  if the implementation is using extensions (which are beyond the
>    scope of this specification) that result in the "azp" (authorized
>    party) Claim being present, those extensions might specify that
>    its "azp" Claim Value MUST be the same as in the ID Token issued
>    when the original authentication occurred; likewise, they might
>    specify that if no "azp" Claim was present in the original ID
>    Token, one MUST NOT be present in the new ID Token,
>
> o  it SHOULD NOT have a "nonce" Claim, even when the ID Token issued
>    at the time of the original authentication contained "nonce";
>    however, if it is present, its value MUST be the same as in the ID
>    Token issued at the time of the original authentication, and
>
> o  otherwise, the same rules apply as apply when issuing an ID Token
>    at the time of the original authentication.
>
> — OIDC Core 1.0 §12.2

**この条文から決まること**：refresh token への応答は、ID Token を含まなくてもよいとされています（might not contain）。
ID Token を返すときは、`iss`、`sub`、`aud` を最初の認証のときの ID Token と同じにしなければなりません（MUST）。
`sid` は、同じにしなければならないクレームに挙がっていません。
最後の項目は、ほかは最初の認証のときに ID Token を発行するのと同じ規則に従う、と書いています。
§12.2 は Core の節なので、ログアウトの仕様が足した `sid` の規則までこの項目が含むかは、条文からは読み切れません。

**なぜこの条文を引くか**：最初の認証のときの「規則」に `sid` が入るなら、その規則は Back-Channel Logout 1.0 §2.1 にあります。
`backchannel_logout_session_supported` の定義と、それに続く `sid` の定義を引きます。

> backchannel_logout_session_supported
>
> OPTIONAL.  Boolean value specifying whether the OP can pass a
> "sid" (session ID) Claim in the Logout Token to identify the RP
> session with the OP.  If supported, the "sid" Claim is also
> included in ID Tokens issued by the OP.  If omitted, the default
> value is "false".
>
> The "sid" (session ID) Claim used in ID Tokens and as a Logout Token
> parameter has the following definition (which is identical to the
> corresponding definition in OpenID Connect Front-Channel Logout 1.0
> [OpenID.FrontChannel]):
>
> sid
>
> OPTIONAL.  Session ID - String identifier for a Session.  This
> represents a Session of a User Agent or device for a logged-in
> End-User at an RP.  Different "sid" values are used to identify
> distinct sessions at an OP.  The "sid" value need only be unique
> in the context of a particular issuer.  Its contents are opaque to
> the RP.  Its syntax is the same as an OAuth 2.0 Client Identifier.
>
> — OIDC Back-Channel Logout 1.0 §2.1

**この条文から決まること**：セッションの対応を示す OP では、OP が発行する ID Token に `sid` が入ります。
§12.2 の最後の項目とこの文を文字どおりに合わせて読むと、refresh token で出し直す ID Token にも `sid` が入ることになります。
一方で、`sid` は、エンドユーザーがログインしているセッションを示す値と定義されています。
示すセッションが無い ID Token に、どの値を入れるかは、どちらの条文も書いていません。

**なぜこの条文を引くか**：`offline_access` の refresh token がログインとどう関わるかは、`offline_access` のスコープを定める OIDC Core 1.0 §11 にあります。

> offline_access
>
> OPTIONAL.  This scope value requests that an OAuth 2.0 Refresh
> Token be issued that can be used to obtain an Access Token that
> grants access to the End-User's UserInfo Endpoint even when the
> End-User is not present (not logged in).
>
> — OIDC Core 1.0 §11

**この条文から決まること**：`offline_access` で発行する refresh token は、エンドユーザーがログインしていないときにも使うためのものです。
いまの OP が、この refresh token をブラウザのセッションに結び付けないのは、この定義によります。
この refresh token で ID Token を出し直すときには、エンドユーザーのセッションがもう無いことがあります。

**なぜこの条文を引くか**：セッションを終えたときに refresh token をどう扱うかは、Back-Channel Logout 1.0 §2.7 が、ログアウトを受けた RP がほかの OP でもあるときの扱いとして書いています。
同じ扱いをこの OP にも当てはめられるかを確かめるために引きます。

> Refresh tokens issued without the "offline_access" property to a
> session being logged out SHOULD be revoked.  Refresh tokens issued
> with the "offline_access" property normally SHOULD NOT be revoked.
>
> — OIDC Back-Channel Logout 1.0 §2.7

**この条文から決まること**：ログアウトするセッションに発行した、`offline_access` を持たない refresh token は失効させるべきで（SHOULD）、`offline_access` を持つ refresh token は、ふつうは失効させるべきではありません（SHOULD NOT）。
いまの OP も、オンラインの refresh token はセッションが終わると使えなくし、`offline_access` の refresh token は使い続けられるようにしています。
そのため、`offline_access` の refresh token では、ログアウトを知らせた後のセッションについて、ID Token を出し直すことがあります。

引いた条文を合わせて読むと、出し直す ID Token に `sid` を入れるか、入れるならどの値か、ID Token を返すかに、選ぶ余地が残ります。
§12.2 の文字どおりの読み方は `sid` を入れる側に、`sid` の定義と `offline_access` の定義は、示すセッションの無い ID Token に `sid` を入れない側に傾きます。

## 比べた案

- **案 A（推奨）**：`offline_access` の refresh token で出し直す ID Token には、`sid` を入れない。オンラインの refresh token で出し直す ID Token には入れる。トークンエンドポイントの条件（`validatedRequest.sessionId !== undefined`）だけで済み、refresh token のレコード、core の型、ストアを変えない。ID Token が、結び付いていないセッションや、終わったセッションを示すことがない。オンラインの refresh token はセッションが終わると使えないので、RP が `sid` を受け取るのは、続いているセッションの ID Token だけになる。失うものは、最初の ID Token にあった `sid` が、出し直した ID Token に無いことである。出し直した ID Token の `sid` で RP 側のセッションを探す RP は、その ID Token ではセッションを探せない。§12.2 の最後の項目を文字どおりに読む人には、規則から外れて見える。
- **案 B**：`offline_access` の refresh token を発行するときに、元になったセッションの `sid` をレコードに保存し、出し直す ID Token に入れ続ける。出し直した ID Token のクレームが、最初の ID Token と揃う。その代わり、`sid` を運ぶ変更が要る。ストアは refresh token のレコードの宣言していないメンバーも保存して返すが、core の `buildValidatedRefreshTokenRequest()` は名指したメンバーだけを検証済みのリクエストへ写すので、core の `RefreshTokenInfo` と `ValidatedRefreshTokenRequest` に `sid` を足すか、OP のステップでレコードのメンバーを読み直すことになる。refresh token を発行するステップと、ローテーションで引き継ぐところも変える。ログアウトの後も、ID Token は終わったセッションを示し続ける。そのセッションのログアウトを受けた RP に、同じ `sid` の新しい ID Token が届き、RP がそれをどう扱うかは仕様に書かれていない。
- **案 C**：ログアウトの機能を有効にした OP では、`offline_access` の refresh token に対して ID Token を返さない。§12.2 は ID Token を含まない応答を認めているので、`sid` の無い ID Token を出さずに済み、保存の形も変えない。その代わり、出し直した ID Token を使っている RP は、ログアウトの機能を有効にした途端にそれを受け取れなくなる。同じ OP で、オンラインの refresh token には ID Token を返し、`offline_access` の refresh token には返さないという違いもできる。

## 確かめ方

人が選んだ案 A を、先頭の `tests` 欄に挙げた Hono のテストで確かめています。
どちらのファイルのテストも、`vi.mock` で `features/feature.js` の `identifiesSessionsOf()` を差し替え、`identifiesSessions` を持つ機能だけの一覧で判断させます。

- `issue-id-token.test.ts` の `sid`：`sessionId` を持たない `refresh_token` のリクエスト（`offline_access` の refresh token）から出し直した ID Token に `sid` が無いことを確かめます。`sessionId` を持つ `refresh_token` のリクエスト（オンラインの refresh token）からは、同じセッション ID の `sessionIdClaimOf()` の値の `sid` が入ることも確かめます。
- `logged-in-clients.test.ts` の `idTokenSidOf`：セッション ID が無いときに `undefined` を返すことを確かめます。

OIDF Conformance Suite のログアウトの 2 つの検査（`oidcc-frontchannel-rp-initiated-logout`、`oidcc-backchannel-rp-initiated-logout`）は、`offline_access` を求めず、refresh token も使わないので、このケースを検査しません。
Suite の `AbstractOIDCCRpInitiatedLogout` は、認可リクエストに `offline_access` を入れないと書いています。
Basic OP の計画の `oidcc-refresh-token` は、discovery が `offline_access` を示すときにそれを求め、出し直した ID Token を最初の ID Token と比べます。
比べるのは `iss`、`sub`、`iat`、`aud`、`auth_time`、`azp` で、`sid` は比べません（条件 `CompareIdTokenClaims`）。
出し直した応答に ID Token が無ければ、比べること自体を飛ばします。
そのため、どの案でも、この検査の結果は変わりません。

## 合意

- 2026-12-15：会話で個別に「案 A」で合意した。問い 1〜8 は、基本的に推す案でよいと答えた。問い 4 の後半について、offline_access の refresh token で出し直す ID Token に sid を入れない案は、これで問題ないとはっきり答えた。

## 経緯

- PR #320 で、記録を足し、実装した。
