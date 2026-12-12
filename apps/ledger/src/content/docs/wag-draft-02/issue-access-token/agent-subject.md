---
title: "アクセストークンで Agent を表す値"
description: WAG で発行するアクセストークンとそのレコードの sub と client_id に、Agent を表すどの値を入れるか。
status: implemented
assessment: needs-choice
specs:
  - WAG draft-02 §4
  - WAG draft-02 §6.1
focus: [issue]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › wagDraft02AgentSubject › should join the registration id and the sub with a colon'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › wagDraft02AgentSubject › should tell apart the same sub of two registrations'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id used more than once'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Registrations › should reject an id that holds a colon'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should issue a bearer access token for an Agent seen for the first time and store its record'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should name the same sub of two registrations as two Agents'
agreed: { on: 2026-12-10, how: individual, where: chat, timing: before, chose: 案 A }
prs: [304]
---

## このページを読む目的

WAG で発行するアクセストークンで、Agent をどの値で表すかを決めたページです。
リソースサーバーやイントロスペクションが見る `sub` と `client_id` で、どの Workload Identity Provider のどの Agent かを区別できるようにする形を残します。

## 判断してほしいこと

このケースは、実装の前に「案 A」で合意しています。
残っている判断はありません。
読み返して、次の点が合意したときの理解と合っているかを確かめてください。

- アクセストークンの `sub` と `client_id` は、どちらも `<登録の id>:<アサーションの sub>` にする。レコードの `sub` と `clientId` も同じ値にする。
- 登録の `id` は、英数字と `.`、`_`、`-` だけを使い、登録の間で重複させない。

## いま見ているところ

図の「Agent のアクセストークンを発行する」です。
[方針 4](../) の「Agent を表す値と有効期間を決める」で示した `wagDraft02AgentSubject()` から出てきた検討です。
登録の `id` の形を確かめるのは、[方針 2](../../verify-assertion/) の `validateWagDraft02Registrations()` です。
有効期間は、[WAG で発行するアクセストークンの有効期間](../access-token-lifetime/) で扱います。

## したこと

WAG で発行するアクセストークンの `sub` と `client_id` は、どちらも `<登録の id>:<アサーションの sub>` にします。登録の `id` は、管理者が Workload Identity Provider の登録ごとに付ける名前で、英数字と `.`、`_`、`-` だけを使い、登録の間で重複させません（`:` を含められないので、最初の `:` で必ず二つに分けられます）。

アクセストークンのレコード（イントロスペクションと失効が読むもの）の `sub` と `clientId` も同じ値です。別の登録の Agent が同じ `sub` を持っていても、トークンとレコードの上では別の値になります。

アサーションの `sub` は、大文字と小文字を区別する文字列として、そのまま使います。

## 根拠

実装しているのは、発行するアクセストークンとそのレコードで、Agent を表す値です。
これを決めるには、仕様で 2 つのことを確かめる必要がありました。
Agent のレコードを何に結び付けなければならないかと、アサーションの `sub` をどの範囲で解釈するかです。

**なぜこの条文を引くか**：Agent Identifier を定めるのは、draft-02 §4 です。
認可サーバーが Agent のレコードをどう持つかも、そこに書かれています。

> An Authorization Server MUST associate records
> for an Agent with its Workload Identity Provider and sub value, never
> on its sub value alone.
>
> — WAG draft-02 §4

**この条文から決まること**：Agent のレコードは、Workload Identity Provider と `sub` の組に結び付けなければならず、`sub` だけに結び付けてはなりません（MUST）。
発行するアクセストークンの `sub` と `client_id` にどんな値を入れるかは、書かれていません。

**なぜこの条文を引くか**：次に、アサーションの `sub` を解釈する範囲を確かめます。
§6.1 で、アサーションごとに認可サーバーがしなければならないことを並べた一文の、最後にあります。

> The Authorization Server
> MUST reject an assertion whose typ header is not oauth-wag+jwt
> (Section 5.1), comparing as described in [RFC7515], Section 4.1.9,
> MUST reject an assertion that matches no registration, MUST verify
> the signature only under a key configured or retrieved for the
> matched registration's issuer identifier - never under key material
> or key locations carried in the assertion ([RFC8725], Section 3.8 and
> [RFC8725], Section 3.10) - and MUST interpret sub and jti only within
> the scope of the matched registration.
>
> — WAG draft-02 §6.1

**この条文から決まること**：`sub` と `jti` は、一致した登録の範囲でだけ解釈しなければなりません（MUST）。
別の登録の Agent が同じ `sub` を持っていても、別の Agent です。
文のほかの部分の、`typ`、登録の照合、署名の鍵は、[アサーションを、experimental の関数で一つずつ検証する](../../verify-assertion/) の下のケースが扱います。

引いた 2 つの条文を合わせて読むと、レコードを Workload Identity Provider と `sub` の組に結び付けることは決まり、その組をアクセストークンにどう表すかに、選ぶ余地が残りました。

## 比べた案

- **案 A（推奨）**：`sub` と `client_id` を `<登録の id>:<アサーションの sub>` にする。文字列を一つ繋ぐだけで、トークンもレコードも、Workload Identity Provider と `sub` の組に結び付く。`sub` だけを見るリソースサーバーやイントロスペクションでも、別の Workload Identity Provider の Agent と区別できる。失うもの：リソースサーバーが見る `sub` が、プラットフォームの Agent Identifier そのものではなくなる。
- **案 B**：`sub` はアサーションの `sub` のままにし、登録は別のクレームとレコードの項目で示す。失うもの：クレームとレコードの型を足す実装が要り、`sub` だけを見る利用者では、別の Workload Identity Provider の同じ `sub` と衝突する。

## 確かめ方

apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

- 2026-12-10：会話で個別に「案 A」で合意した。これも仕様に書いていないと思うので、衝突はあまり気にせず、実装の単純さを基準に考えてほしい。仕様に書いているなら、それに合わせてほしい。（Claude は、§4 が Workload Identity Provider と sub の組でレコードを結び付けることを求めているので、それを満たす最も単純な形の案 A と受け取った。）

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「Agent のアクセストークンを発行する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、比べた案、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§6.1 の引用を、文の途中で切らずに文の全体にした。振る舞い、比べた案、合意は変えていない。
