---
title: "アサーションの aud がトークンエンドポイントの URL のとき"
description: アサーションの aud として、この OP の issuer identifier のほかに、トークンエンドポイントの URL も受け付けるか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §5.1
focus: [claims]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept the token endpoint URL as the audience when it is listed'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept an aud that is a single-element array'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an aud with more than one value'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an aud that names another authorization server'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject the token endpoint URL when only the issuer identifier is listed'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should accept the token endpoint URL as the audience'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an assertion for another authorization server'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an assertion with more than one audience'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 B }
prs: [304]
---

## このページを読む目的

アサーションの `aud` に、どの値を受け付けるかを決めたページです。
`aud` は、アサーションがどの認可サーバーに宛てたものかを示すので、ほかの認可サーバー宛てのアサーションを受け付けないための境目を、ここに残します。

## 判断してほしいこと

このケースは、実装の前に「案 B」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- `aud` は、この OP の issuer identifier か、トークンエンドポイントの URL（`<issuer>/token`）のどちらかと一致する、一つの値でなければならない。
- 文字列か、要素が一つの配列を受け付け、要素が二つ以上の配列は拒否する。

## いま見ているところ

図の「クレームを検証する」です。
[方針 2](../) の「検証を、experimental の関数に分けて順に呼ぶ」で示した、`validateWagDraft02Claims()` の呼び出しから出てきた検討です。
引き換えの関数は、受け付ける `aud` の値の一覧（`audiences`）として、issuer identifier と、トークンエンドポイントの URL の 2 つを渡しています。
ほかのクレームの検証は、[必須のクレームが欠けた、または期限の切れたアサーション](../required-claims/) で扱います。

## したこと

アサーションの `aud` は、この OP の issuer identifier か、この OP のトークンエンドポイントの URL（`<issuer>/token`）のどちらかと一致する、一つの値でなければなりません。文字列か、要素が一つの配列を受け付けます。どちらとも一致しない値と、要素が二つ以上の配列は、`invalid_grant` で拒否します。

## 根拠

実装しているのは、アサーションの `aud` に受け付ける値です。
これを決めるには、仕様で、受け付けなければならない値と、受け付けてよい値を確かめる必要がありました。

**なぜこの条文を引くか**：WAG のアサーションのクレームを定める draft-02 §5.1 は、`aud` に受け付ける値も書いています。

> An Authorization Server MUST accept its issuer
> identifier as the audience; it MAY also accept its token endpoint
> URL, which [RFC7523BIS] continues to permit for authorization
> grants.
>
> — WAG draft-02 §5.1

**この条文から決まること**：issuer identifier を `aud` として受け付けることは MUST です。
トークンエンドポイントの URL も受け付けるかは MAY で、受け付けても受け付けなくても仕様に沿います。

引いた条文からは、issuer identifier を受け付けることだけが決まり、トークンエンドポイントの URL を受け付けるかに、選ぶ余地が残りました。

## 比べた案

- **案 A（推奨）**：issuer identifier だけを受け付ける。§5.1 の MUST の範囲で、比べる値が一つで済む。失うもの：RFC 7523 の作法でトークンエンドポイントの URL を `aud` に入れる Workload Identity Provider のアサーションを受けられない。
- **案 B**：トークンエンドポイントの URL も受け付ける。RFC 7523 の作法の発行者とも繋がる。失うもの：`aud` として受ける値が二つになる。
- **案 C**：設定で切り替える（既定は issuer identifier だけ）。失うもの：設定の項目が一つ増える。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 B」で合意した。選択肢から「B: トークンエンドポイントも」を選んだ。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「アサーションを、experimental の関数で一つずつ検証する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
