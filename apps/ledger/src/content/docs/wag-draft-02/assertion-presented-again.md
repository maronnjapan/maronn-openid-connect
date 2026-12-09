---
title: "同じアサーションがもう一度提示されたとき"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §9
  - RFC 7523 §3
tests:
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Access token › should accept the same assertion again while it is valid'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an assertion without jti'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an assertion that lacks a required claim'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 B }
---

## したこと

同じアサーション（同じ `jti`）がもう一度提示されても、有効期間のあいだは受け付けます。OP は、受け付けた `jti` を覚えません。`jti` は必須のクレームとして、あることだけを確かめます（[必須のクレームが欠けた、または期限の切れたアサーション](../required-claims/)）。

盗まれたアサーションの使える範囲は、短い有効期間、`aud`、`resource` と方針による権限の絞り込みで限ります。

## 根拠

> Replay: whether an Authorization Server is required to reject a
> jti it has already accepted while the assertion is still valid, or
> whether that stays optional as in [RFC7523], Section 3.
>
> — WAG draft-02 §9

> The authorization server MAY
> ensure that JWTs are not replayed by maintaining the set of used
> "jti" values for the length of time for which the JWT would be
> considered valid based on the applicable "exp" instant.
>
> — RFC 7523 §3

draft-02 は、`jti` の再利用を拒否することを求めるかを未決の課題にしています。RFC 7523 でも MAY です。そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：一致した登録の範囲で `jti` を覚え、アサーションの期限まで同じ `jti` を `invalid_grant` で拒否する。クライアント認証のないベアラーのアサーションなので、盗まれたアサーションが使える回数を 1 回に限れる。失うもの：`jti` を覚える処理とストアへの書き込みが要る。
- **案 B**：`jti` を覚えず、有効期間のあいだは何度でも受け付ける（ID-JAG の引き換えと同じ）。実装が最も少ない。失うもの：盗まれたアサーションを、期限まで繰り返し使える。
- **案 C**：設定で切り替える（既定は 1 回だけ）。失うもの：案 A の処理に加えて、設定の項目が一つ増える。

## 確かめ方

apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 B」で合意した。1 回だけでよいとも思うが、仕様に厳密には書いていないと思うので、実装が少なくなることを第一に考えて実装してほしい。（Claude は、jti を覚える処理を持たない案 B と受け取った。）

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
