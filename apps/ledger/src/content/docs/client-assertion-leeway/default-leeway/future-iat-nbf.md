---
title: "未来の iat と nbf を何秒まで受け付けるか"
description: private_key_jwt のクライアントアサーションの iat、nbf が未来のとき、および exp を過ぎたときに、時計のずれを何秒まで許すかを決めるケース。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - RFC 7523 §3
focus: [ times ]
tests:
  - "apps/hono/src/oidc-provider/core/client-assertion.test.ts › validateClientAssertionClaims › should accept an iat and nbf 10 seconds in the future by default"
  - "apps/hono/src/oidc-provider/core/client-assertion.test.ts › validateClientAssertionClaims › should reject an iat 31 seconds in the future by default"
  - "apps/hono/src/oidc-provider/core/client-assertion.test.ts › validateClientAssertionClaims › should return the jti and the end of the replay window (exp plus leeway)"
agreed: { on: 2026-12-17, how: individual, where: chat, timing: before, chose: 案 A：30 秒 }
---

## このページを読む目的

クライアントアサーションの時刻の許容を、なぜ 30 秒にするのかを、仕様の条文から辿るページです。

## 判断してほしいこと

- 既定値を下げる PR を出すことには、2026-12-17 にチャットで合意を得ました。そのとき値は例として 30 秒を示しただけなので、30 秒という値でよいかを PR で確かめてください。

## いま見ているところ

図の「exp、iat、nbf を許容つきで確かめる」の中の、許容の秒数そのものを決めます。
親の実装方針の [core の既定の許容を 30 秒にする](./) が変える定数 `DEFAULT_CLIENT_ASSERTION_LEEWAY_SECONDS` の値です。
この値は `validateClientAssertionTimes()` に渡り、`iat` と `nbf` が未来か、`exp` を過ぎたかを判定する幅になります。

## したこと

許容を 30 秒にしました。
OP は、`iat` か `nbf` が現在時刻の 30 秒より後のアサーションと、`exp` が現在時刻の 30 秒前以前のアサーションを、`invalid_client` で断ります。

## 根拠

core は、クライアントアサーションの `exp`、`iat`、`nbf` を、時計のずれを許して確かめています。
許す秒数を決めるには、未来の `iat` と `nbf` をどこまで受け付けなければならないかと、どこから断らなければならないかを知る必要があります。

**なぜこの条文を引くか**：未来の `iat` と `nbf` を受け付ける下限と、断る上限を決めるためです。

> 1. to accommodate clock offsets, shall accept JWTs with an `iat` or `nbf` timestamp between 0 
>    and 10 seconds in the future but shall reject JWTs with an `iat` or `nbf` timestamp greater than
>    60 seconds in the future. See Note 3 for further details and rationale; and
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**：許容は 10 秒以上 60 秒以下にしなければなりません。
60 秒は上限なので、60 秒ちょうどにすると、60 秒を少し超えたアサーションが、OP に届くまでの遅れだけで受け付けられます。
この範囲の中のどの値にするかは決まりません。

**なぜこの条文を引くか**：10 秒から 60 秒の中で値を選ぶ手がかりを得るためです。上の条文が理由として挙げる Note 3 です。

> Clock skew is a cause of many interoperability issues. Even a few hundred milliseconds of clock
> skew can cause JWTs to be rejected for being "issued in the future". The DPoP specification 
> [@!RFC9449] suggests that JWTs  are accepted in the reasonably near future (on the order of seconds 
> or minutes). This document goes further by requiring authorization servers to accept JWTs that
> have timestamps up to 10 seconds in the future. 10 seconds was chosen as a value that does not 
> affect security while greatly increasing interoperability. Implementers are free to accept JWTs
> with a timestamp of up to 60 seconds in the future. Some ecosystems have found that the value of 30 seconds 
> is needed to fully eliminate clock skew issues. To prevent implementations switching off 
> `iat` and `nbf` checks completely this document imposes a maximum timestamp in the future of 60 seconds.
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**：時計のずれを解消するのに 30 秒が要ったエコシステムがあると挙げています。
60 秒までは受け付けてよいとしていますが、どの値にするかは実装に任せています。

**なぜこの条文を引くか**：同じ許容を `exp` にも使うので、`exp` の検査に時計のずれを許してよいかを確かめるためです。

> 4.   The JWT MUST contain an "exp" (expiration time) claim that
>      limits the time window during which the JWT can be used.  The
>      authorization server MUST reject any JWT with an expiration time
>      that has passed, subject to allowable clock skew between
>      systems.  Note that the authorization server may reject JWTs
>      with an "exp" claim value that is unreasonably far in the
>      future.
>
> — RFC 7523 §3

**この条文から決まること**：`exp` を過ぎたアサーションは断らなければなりませんが、時計のずれを許してよいことが決まります。
許す秒数は決まりません。

二つの条文を合わせると、許容は 10 秒以上 60 秒以下の範囲で選べ、選ぶ余地が残ります。

## 比べた案

- **案 A（推奨）：30 秒**：FAPI 2.0 の NOTE 3 が、時計のずれを解消するのに要るとした値です。上限の 60 秒まで 30 秒の余裕があるので、OIDF の試験が送る 62 秒先のアサーションを、遅れがあっても断れます。60 秒にしていた利用者では、時計が 30 秒から 60 秒ずれたクライアントが断られるようになります。
- **案 B：60 秒のまま**：時計が大きくずれたクライアントも受け付けます。OIDF の試験の 62 秒先のアサーションを断れる余裕は 2 秒しかなく、2026-12-17 の試験では 40 回のうち 1 回受け付けました。
- **案 C：10 秒**：FAPI 2.0 が受け付けを求める下限で、上限までの余裕が最も大きくなります。時計が 10 秒より大きくずれたクライアントが断られ、NOTE 3 が「解消に 30 秒が要った」とする環境では、正しいクライアントの認証が失敗します。

## 確かめ方

- `apps/hono/src/oidc-provider/core/client-assertion.test.ts` の `should accept an iat and nbf 10 seconds in the future by default`：既定の許容で、10 秒先の `iat` と `nbf` を受け付けることを確かめます。
- `apps/hono/src/oidc-provider/core/client-assertion.test.ts` の `should reject an iat 31 seconds in the future by default`：既定の許容で、31 秒先の `iat` を断ることを確かめます。
- `apps/hono/src/oidc-provider/core/client-assertion.test.ts` の `should return the jti and the end of the replay window (exp plus leeway)`：`jti` を `exp` の 30 秒後まで覚えることを確かめます。
- OIDF Conformance Suite の `fapi2-security-profile-final-ensure-invalid-client-assertions-fail`：62 秒先の `iat` と `nbf` を断り、8 秒先を受け付けることを確かめます。

## 合意

- 2026-12-17：会話で個別に「案 A：30 秒」で合意した。許容が 60 秒ちょうどで余裕が 2 秒しかないと伝え、既定値を下げる PR（値の例として 30 秒）を出すかを尋ねたところ、「PRを出す」と答えた

## 経緯

- この対応の PR で、このケースを足しました。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
