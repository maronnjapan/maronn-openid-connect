---
title: "同じアサーションがもう一度提示されたとき"
description: 有効期間のあいだに、同じ jti のアサーションがもう一度提示されたときに、受け付けるか拒否するか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §9
  - RFC 7523 §3
focus: [claims]
tests:
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should accept the same assertion again while it is valid'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Assertion › should reject an assertion without jti'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should reject an assertion that lacks a required claim'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 B }
prs: [304]
---

## このページを読む目的

同じアサーションがもう一度提示されたときに、OP が受け付けるかを決めたページです。
WAG はクライアント認証のないベアラーのアサーションなので、盗まれたアサーションがどこまで使えるかに関わります。

## 判断してほしいこと

このケースは、実装の前に「案 B」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- OP は、受け付けた `jti` を覚えない。同じアサーションは、有効期間のあいだ何度でも受け付ける。
- 盗まれたアサーションが使える範囲は、短い有効期間、`aud`、`resource` と方針による権限の絞り込みで限る。

## いま見ているところ

図の「クレームを検証する」です。
[方針 2](../) の「クレームを検証する」で示した `validateWagDraft02Claims()` は、`jti` があることだけを確かめ、受け付けた値を覚えません。
この振る舞いが、このケースの検討です。
`jti` があることを確かめる部分は、[必須のクレームが欠けた、または期限の切れたアサーション](../required-claims/) で扱います。

## したこと

同じアサーション（同じ `jti`）がもう一度提示されても、有効期間のあいだは受け付けます。OP は、受け付けた `jti` を覚えません。`jti` は必須のクレームとして、あることだけを確かめます（[必須のクレームが欠けた、または期限の切れたアサーション](../required-claims/)）。

盗まれたアサーションの使える範囲は、短い有効期間、`aud`、`resource` と方針による権限の絞り込みで限ります。

## 根拠

実装しているのは、同じアサーションがもう一度提示されたときの扱いです。
これを決めるには、仕様で、受け付けた `jti` を覚えて再提示を拒否することが求められているかを確かめる必要がありました。

**なぜこの条文を引くか**：draft-02 は、まだ決まっていないことを §9 の未決の課題に並べています。
再提示の扱いは、その一つです。

> Replay: whether an Authorization Server is required to reject a
> jti it has already accepted while the assertion is still valid, or
> whether that stays optional as in [RFC7523], Section 3.
>
> — WAG draft-02 §9

**この条文から決まること**：draft-02 の第 2 版は、有効なあいだに再提示されたアサーションを拒否することを求めるかを、決めていません。
RFC 7523 §3 と同じく任意のままにすることも、選択肢として残しています。

**なぜこの条文を引くか**：§9 が比べている RFC 7523 §3 は、アサーションにする JWT の形と処理を定め、`jti` の扱いもそこに書いています。

> The authorization server MAY
> ensure that JWTs are not replayed by maintaining the set of used
> "jti" values for the length of time for which the JWT would be
> considered valid based on the applicable "exp" instant.
>
> — RFC 7523 §3

**この条文から決まること**：使われた `jti` を、アサーションの有効期間のあいだ覚えて再提示を防ぐことは、MAY です。

引いた 2 つの条文を合わせて読むと、再提示を拒否することは、どちらの仕様でも求められていません。
拒否するかどうかに、選ぶ余地がありました。

## 比べた案

- **案 A（推奨）**：一致した登録の範囲で `jti` を覚え、アサーションの期限まで同じ `jti` を `invalid_grant` で拒否する。クライアント認証のないベアラーのアサーションなので、盗まれたアサーションが使える回数を 1 回に限れる。失うもの：`jti` を覚える処理とストアへの書き込みが要る。
- **案 B**：`jti` を覚えず、有効期間のあいだは何度でも受け付ける（ID-JAG の引き換えと同じ）。実装が最も少ない。失うもの：盗まれたアサーションを、期限まで繰り返し使える。
- **案 C**：設定で切り替える（既定は 1 回だけ）。失うもの：案 A の処理に加えて、設定の項目が一つ増える。

## 確かめ方

apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 B」で合意した。1 回だけでよいとも思うが、仕様に厳密には書いていないと思うので、実装が少なくなることを第一に考えて実装してほしい。（Claude は、jti を覚える処理を持たない案 B と受け取った。）

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「アサーションを、experimental の関数で一つずつ検証する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
