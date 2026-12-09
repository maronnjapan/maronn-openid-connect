---
title: "アサーションの aud がトークンエンドポイントの URL のとき"
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5.1
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept the token endpoint URL as the audience when it is listed'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept an aud that is a single-element array'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an aud with more than one value'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an aud that names another authorization server'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject the token endpoint URL when only the issuer identifier is listed'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should accept the token endpoint URL as the audience'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an assertion for another authorization server'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/steps/dispatch-wag-draft-02.test.ts › redeemWagDraft02 › Assertion › should reject an assertion with more than one audience'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 B }
---

## したこと

アサーションの `aud` は、この OP の issuer identifier か、この OP のトークンエンドポイントの URL（`<issuer>/token`）のどちらかと一致する、一つの値でなければなりません。文字列か、要素が一つの配列を受け付けます。どちらとも一致しない値と、要素が二つ以上の配列は、`invalid_grant` で拒否します。

## 根拠

> An Authorization Server MUST accept its issuer
> identifier as the audience; it MAY also accept its token endpoint
> URL, which [RFC7523BIS] continues to permit for authorization
> grants.
>
> — WAG draft-02 §5.1

issuer identifier を受け付けることは決まっています。トークンエンドポイントの URL も受け付けるかは MAY で、そこに選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：issuer identifier だけを受け付ける。§5.1 の MUST の範囲で、比べる値が一つで済む。失うもの：RFC 7523 の作法でトークンエンドポイントの URL を `aud` に入れる Workload Identity Provider のアサーションを受けられない。
- **案 B**：トークンエンドポイントの URL も受け付ける。RFC 7523 の作法の発行者とも繋がる。失うもの：`aud` として受ける値が二つになる。
- **案 C**：設定で切り替える（既定は issuer identifier だけ）。失うもの：設定の項目が一つ増える。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じステップのファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 B」で合意した。選択肢から「B: トークンエンドポイントも」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
