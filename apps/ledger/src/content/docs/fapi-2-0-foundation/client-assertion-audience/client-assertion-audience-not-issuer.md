---
title: "クライアントアサーションの aud が issuer の文字列でなかったとき"
description: private_key_jwt のクライアントアサーションの aud に、エンドポイントの URL や配列が入っていたときに、OP が受け付けるかどうか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - OIDC Core 1.0 §9
focus: [clientAuth]
tests:
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should accept an assertion whose aud is the issuer as a string'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should reject an assertion whose aud is %s with invalid_client'
  - 'apps/hono/src/oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should accept an assertion whose aud is %s while the setting is off'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should accept an assertion whose aud is the issuer as a string'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should reject an assertion whose aud is %s with invalid_client'
  - 'apps/nextjs/src/app/_oidc-provider/client-auth.test.ts › a client assertion when only the issuer is accepted as its aud › should accept an assertion whose aud is %s while the setting is off'
conformance:
  - fapi2-security-profile-final-ensure-invalid-client-assertions-fail
agreed: { on: 2026-12-10, how: bulk, where: chat, timing: before, chose: 案 A }
prs: [305]
---

## このページを読む目的

設定 `requireIssuerAsClientAssertionAudience` を `true` にした OP が、クライアントアサーションの `aud` に何を受け付けるかを決めたページです。
OpenID Connect と FAPI 2.0 は、`aud` に違う値を求めます。
どちらを既定にし、どう切り替えるかを 3 つの案で比べて選んだ経緯を、ここに残しました。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- 設定の既定は `false` で、設定しない OP は、これまでどおり、エンドポイントの URL も issuer も、文字列でも配列でも受け付ける。
- `true` のときは、issuer と同じ文字列だけを受け付け、エンドポイントの URL と配列（issuer だけを入れた配列も含む）を `invalid_client` で拒否する。

## いま見ているところ

図の「クライアントを認証できたか」のうち、`private_key_jwt` のクライアントアサーションを検証する部分です。
[方針 1](../) のコードでは、アサーションを検証する関数が、`aud` に受け付ける値の一覧を `clientAssertionAudiencesOf()` から受け取ります。
その前に、`requireStringAudienceWhenIssuerOnly()` が配列の `aud` を断ります。
このケースは、その 2 つの関数が、設定の値ごとに何を受け付け、何を断るかを決めています。

## したこと

設定 `requireIssuerAsClientAssertionAudience` を足しました。既定は `false` です。

- `false`（既定）：これまでと同じです。`aud` は文字列でも配列でもよく、呼ばれたエンドポイントの URL か issuer を含んでいれば受け付けます。
- `true`：`aud` が issuer と同じ文字列のときだけ受け付けます。エンドポイントの URL（トークンエンドポイントや PAR エンドポイントの URL）と、配列（issuer だけを入れた配列も含む）は、`invalid_client` で拒否します。

設定は、クライアントアサーションを検証するすべてのエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）に同じように効きます。

## 根拠

実装しているのは、クライアントアサーションの `aud` に受け付ける値を、設定で絞ることです。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
FAPI 2.0 が `aud` に何を求めるかと、設定の無い OP がいま受け付けている `aud` が、どの条文に基づくかです。

**なぜこの条文を引くか**：まず、設定を `true` にした OP が満たそうとする要求そのものを確かめます。
FAPI 2.0 Security Profile が認可サーバーに求めることを並べた §5.3.2.1 に、クライアントアサーションの `aud` の項目があります。

> shall only accept its issuer identifier value (as defined in [@RFC8414]) as a string in the
> `aud` claim received in client authentication assertions;
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**：FAPI 2.0 の認可サーバーが受け付ける `aud` は、issuer の値だけです。
「as a string」とあるので、issuer を入れた配列は、この要求の言う形ではありません。
汎用の OP が、この要求をいつも満たすのか、設定で切り替えるのかは、この条文からは決まりません。

**なぜこの条文を引くか**：次に、これまでの OP がエンドポイントの URL を受け付けてきた理由を確かめます。
`private_key_jwt` のクライアント認証を定める OIDC Core 1.0 §9 が、アサーションの `aud` を説明しています。

> The Authorization Server MUST verify that it is an intended
> audience for the token.  The Audience SHOULD be the URL of the
> Authorization Server's Token Endpoint.
>
> — OIDC Core 1.0 §9

**この条文から決まること**：認可サーバーは、自分がアサーションの宛先であることを確かめなければなりません。
`aud` をトークンエンドポイントの URL にすることは SHOULD なので、この条文に従うクライアントは、issuer ではなくトークンエンドポイントの URL を送ります。

OIDC Core 1.0 §9 は `aud` をトークンエンドポイントの URL にすることを SHOULD とし、FAPI 2.0 は issuer の文字列だけを受け付けることを求めます。
二つは両立しないので、どちらを既定にするか、どう切り替えるかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`。OIDC Core 1.0 の SHOULD に従ってトークンエンドポイントの URL を `aud` に入れる既存のクライアントが、そのまま動く。FAPI 2.0 の OP は `true` にする。設定を忘れた OP は、FAPI 2.0 の要求を満たさない。
- **案 B**：設定を作らず、常に issuer の文字列だけを受け付ける。`aud` を別のエンドポイントに使い回す攻撃への対策が、すべての OP に効く。トークンエンドポイントの URL を `aud` に入れるクライアントが認証できなくなる破壊的な変更で、OpenID Connect の適合性テストにも響く。
- **案 C**：`true` のときも、issuer だけを入れた 1 要素の配列は受け付ける。配列で送るクライアントに応えられる。FAPI 2.0 の「文字列として」に合わない。

## 確かめ方

- apps/hono と apps/nextjs の `client-auth.test.ts`（先頭の `tests` 欄）で、`true` のときに、issuer の文字列を受け付けること、トークンエンドポイントの URL、PAR エンドポイントの URL、別のエンドポイントの URL、issuer だけを入れた配列、issuer とほかの値を入れた配列を `invalid_client` で拒否すること、`false` のときにこれまでどおり受け付けることを確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` に HTTP でリクエストを送り、PAR エンドポイントとトークンエンドポイントが、`aud` がエンドポイントの URL のアサーションと、issuer を入れた配列のアサーションを 401 の `invalid_client` で拒否し、issuer の文字列のアサーションを受け付けることを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-invalid-client-assertions-fail` で、`aud` が PAR エンドポイントの URL、トークンエンドポイントの URL、issuer を含む配列のアサーションが拒否されることを検査します。このプランを tests/conformance に足しましたが、この実装ではまだ実行していません。2026-12-06 に、設定の無い main と同じコードで 1 回実行したときは、このモジュールだけが OP の振る舞いで失敗しました。プランの足し方と、まだ実行していない理由は、[方針 4](../../checks-and-release/) に書きました。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「オーディエンスは true のときに issuer と同じ文字列のときだけ受け付けるというところはそのままでよい」と言った。提案（案 A：個別の設定、既定は false、true のときは issuer の文字列だけを受け付け、エンドポイントの URL と配列は invalid_client）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録を、対応とケースの二段だった台帳の形へ移した。提案の中身は変えていない。
- 設定 `requireIssuerAsClientAssertionAudience` を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳を対応、実装方針、ケースの三段にした PR #306 が main に入ったので、PR #305 で、この記録を実装方針「クライアントアサーションの aud を issuer の文字列に限る」の下へ移し、読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
