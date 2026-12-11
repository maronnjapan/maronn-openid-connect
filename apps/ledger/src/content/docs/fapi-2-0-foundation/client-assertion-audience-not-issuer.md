---
title: "クライアントアサーションの aud が issuer の文字列でなかったとき"
description: private_key_jwt のクライアントアサーションの aud に、エンドポイントの URL や配列が入っていたときに、OP が受け付けるかどうか。
status: implemented
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - OIDC Core 1.0 §9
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
---

## したこと

設定 `requireIssuerAsClientAssertionAudience` を足しました。既定は `false` です。

- `false`（既定）：これまでと同じです。`aud` は文字列でも配列でもよく、呼ばれたエンドポイントの URL か issuer を含んでいれば受け付けます。
- `true`：`aud` が issuer と同じ文字列のときだけ受け付けます。エンドポイントの URL（トークンエンドポイントや PAR エンドポイントの URL）と、配列（issuer だけを入れた配列も含む）は、`invalid_client` で拒否します。

設定は、クライアントアサーションを検証するすべてのエンドポイント（トークン、PAR、イントロスペクション、リボケーション、デバイス認可、CIBA）に同じように効きます。

## 根拠

> shall only accept its issuer identifier value (as defined in [@RFC8414]) as a string in the
> `aud` claim received in client authentication assertions;
>
> — FAPI 2.0 Security Profile §5.3.2.1

> The Authorization Server MUST verify that it is an intended
> audience for the token.  The Audience SHOULD be the URL of the
> Authorization Server's Token Endpoint.
>
> — OIDC Core 1.0 §9

OIDC Core 1.0 §9 は `aud` をトークンエンドポイントの URL にすることを SHOULD とし、FAPI 2.0 は issuer の文字列だけを受け付けることを求めます。二つは両立しないので、どちらを既定にするか、どう切り替えるかに選ぶ余地があります。

## 比べた案

- **案 A（推奨）**：個別の設定にし、既定は `false`。OIDC Core 1.0 の SHOULD に従ってトークンエンドポイントの URL を `aud` に入れる既存のクライアントが、そのまま動く。FAPI 2.0 の OP は `true` にする。設定を忘れた OP は、FAPI 2.0 の要求を満たさない。
- **案 B**：設定を作らず、常に issuer の文字列だけを受け付ける。`aud` を別のエンドポイントに使い回す攻撃への対策が、すべての OP に効く。トークンエンドポイントの URL を `aud` に入れるクライアントが認証できなくなる破壊的な変更で、OpenID Connect の適合性テストにも響く。
- **案 C**：`true` のときも、issuer だけを入れた 1 要素の配列は受け付ける。配列で送るクライアントに応えられる。FAPI 2.0 の「文字列として」に合わない。

## 実装

クライアントアサーションを検証する関数が、設定を読んで、`aud` に受け付ける値を絞ります。

- `apps/hono/src/oidc-provider/config.ts` に、設定 `requireIssuerAsClientAssertionAudience`（既定は `false`）を足しました。
- `apps/hono/src/oidc-provider/client-auth.ts` の `verifyPrivateKeyJwtAssertion()` が、アサーションを分解した後、クレームを検証する前に `requireStringAudienceWhenIssuerOnly()` を呼びます。
- 同じファイルの `requireStringAudienceWhenIssuerOnly()` が、設定が `true` で `aud` が文字列でないときに、`invalid_client` を投げます。issuer だけを入れた配列も拒否します（`apps/hono/src/oidc-provider/client-auth.ts`）。
- 同じファイルの `clientAssertionAudiencesOf()` が、設定が `true` のときは issuer だけを、`false` のときは、呼ばれたエンドポイントの URL、issuer、そのエンドポイントの mTLS 用の別名の URL を返します（`apps/hono/src/oidc-provider/client-auth.ts`）。
- `packages/core/src/client-assertion.ts` の `validateClientAssertionClaims()` が、`aud` を、渡された値と照らし合わせます。core は変えていません。
- 6 つのエンドポイントのクライアント認証のステップは、どれも `apps/hono/src/oidc-provider/client-auth.ts` の `verifyPresentedClientCredential()` を通るので、設定は同じように効きます。
- Next.js は、同じ関数を `apps/nextjs/src/app/_oidc-provider/client-auth.ts` に持ちます。

## 確かめ方

- apps/hono と apps/nextjs の `client-auth.test.ts`（先頭の `tests` 欄）で、`true` のときに、issuer の文字列を受け付けること、トークンエンドポイントの URL、PAR エンドポイントの URL、別のエンドポイントの URL、issuer だけを入れた配列、issuer とほかの値を入れた配列を `invalid_client` で拒否すること、`false` のときにこれまでどおり受け付けることを確かめています。
- 2026-12-10 に、FAPI 2.0 の設定で起動した `samples/hono-cloudflare` に HTTP でリクエストを送り、PAR エンドポイントとトークンエンドポイントが、`aud` がエンドポイントの URL のアサーションと、issuer を入れた配列のアサーションを 401 の `invalid_client` で拒否し、issuer の文字列のアサーションを受け付けることを確かめました。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-invalid-client-assertions-fail` で、`aud` が PAR エンドポイントの URL、トークンエンドポイントの URL、issuer を含む配列のアサーションが拒否されることを検査します。このプランを tests/conformance に足しましたが、この実装ではまだ実行していません。2026-12-06 に、設定の無い main と同じコードで 1 回実行したときは、このモジュールだけが OP の振る舞いで失敗しました。

## 合意

- 2026-12-10：会話でまとめて「案 A」で合意した。確認したいことへの返事として、「オーディエンスは true のときに issuer と同じ文字列のときだけ受け付けるというところはそのままでよい」と言った。提案（案 A：個別の設定、既定は false、true のときは issuer の文字列だけを受け付け、エンドポイントの URL と配列は invalid_client）のままにする。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
- 設定 `requireIssuerAsClientAssertionAudience` を実装した。関数ごとの意図は、変更メモ `apps/map/changes/fapi-2-0-settings-and-certificate-bound-tokens.md` にある。
- 台帳の記録に「実装」の節を足した PR #305 で、この記録の「実装」を、いまのコードから書いた。コードは変えていない。
