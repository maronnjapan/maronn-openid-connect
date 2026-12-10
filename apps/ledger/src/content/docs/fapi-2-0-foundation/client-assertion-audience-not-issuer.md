---
title: "クライアントアサーションの aud が issuer の文字列でなかったとき"
description: private_key_jwt のクライアントアサーションの aud に、エンドポイントの URL や配列が入っていたときに、OP が受け付けるかどうか。
status: proposed
assessment: needs-choice
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
  - OIDC Core 1.0 §9
---

## したこと

まだ合意していません。次の提案（比べた案の案 A）を載せています。

設定 `requireIssuerAsClientAssertionAudience` を足します。既定は `false` です。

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

## 確かめ方

- まだ実装していないので、テストはありません。実装する PR で、`true` のときに issuer の文字列を受け付けること、トークンエンドポイントの URL、PAR エンドポイントの URL、issuer を含む配列を `invalid_client` で拒否すること、`false` のときにこれまでどおり受け付けることのテストを足します。
- OIDF Conformance Suite の FAPI 2.0 のプランは、`fapi2-security-profile-final-ensure-invalid-client-assertions-fail` で、`aud` が PAR エンドポイントの URL、トークンエンドポイントの URL、issuer を含む配列のアサーションが拒否されることを検査します。2026-12-06 に、このプランを手元で 1 回実行しました（main と同じコードの Hono のアプリ、クライアント認証は private_key_jwt、送信者制約は DPoP）。このモジュールだけが OP の振る舞いで失敗し、失敗したのは `aud` が PAR エンドポイントの URL のアサーションと、issuer を含む配列のアサーションを PAR エンドポイントが受け付けた 2 件でした。tests/conformance には、まだこのプランを足していません。

## 合意

まだ合意していません。

## 経緯

- FAPI 2.0 の土台になる設定を提案したブランチ（`ccr-0b253c83-vqm8lg`、マージしていない）で、この記録を書いた。実装はまだ無い。
- mTLS の実装を始めたブランチで、この記録をいまの台帳の形（対応とケースの二段）へ移した。提案の中身は変えていない。
