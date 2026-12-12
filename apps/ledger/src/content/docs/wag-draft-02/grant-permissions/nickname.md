---
title: "アサーションに nickname があるとき"
description: アサーションの nickname を、認可の判断にも、Agent の識別にも、発行するトークンにも使わないこと。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5.1
  - WAG draft-02 §10
focus: [permissions, issue]
tests:
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › validateWagDraft02Claims › should accept any nickname without reading it'
  - 'packages/experimental/src/wag-draft-02/redeem-wag-draft-02.test.ts › omitWagDraft02Nickname › should hand the policy every claim but the nickname'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should hand the policy the claims of the assertion without the nickname'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Permissions › should issue the same token whatever the nickname is'
prs: [304]
---

## このページを読む目的

アサーションの `nickname` クレームを、OP がどう扱うかを決めたページです。
`nickname` は、プラットフォームで自由に書ける表示用の値で、一意でなく、ほかの Agent や人を装えます。
それを OP がどこにも使わないことを、ここに残します。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- 登録の方針に渡すクレームから `nickname` を取り除き、発行するトークンとそのレコードにも入れないことでよいか。
- 仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「登録の方針で、リソースとスコープを決める」と「Agent のアクセストークンを発行する」です。
[方針 3](../) の「方針に nickname を渡さない」で示した `omitWagDraft02Nickname()` から出てきた検討です。
引き換えの関数は、この関数で `nickname` を取り除いたクレームを、登録の方針に渡します。
[方針 4](../../issue-access-token/) で発行するアクセストークンとそのレコードは、登録の `id` と `sub` から作る値と、方針で決めた範囲だけでできていて、`nickname` を入れていません。

## したこと

アサーションの `nickname` は、認可の判断にも、Agent の識別にも使いません。登録の方針（`permissions`）には、アサーションのクレームから `nickname` を取り除いたものを渡します。発行するアクセストークンと、そのレコードにも入れません。

`nickname` があってもなくても、どんな値でも、アサーションの検証と発行するトークンは変わりません。

## 根拠

実装しているのは、アサーションの `nickname` の扱いです。
これを決めるには、仕様で、`nickname` を何に使ってよく、何に使ってはならないかを確かめる必要がありました。

**なぜこの条文を引くか**：`nickname` クレームを定めるのは、draft-02 §5.1 です。

> nickname  OPTIONAL - A human-readable nickname for the Agent, for
> display only and never an input to authorization (Section 10).
>
> — WAG draft-02 §5.1

**この条文から決まること**：`nickname` は任意（OPTIONAL）のクレームで、表示のためだけの値です。
認可の入力にしてはならないことが、ここにも書かれています。

**なぜこの条文を引くか**：§5.1 が参照する §10 は、`nickname` を受け取った認可サーバーがしてはならないことを、その理由と合わせて、より詳しく書いています。

> The nickname claim is free text set at the Platform: it is not
> unique, can change, and can imitate another Agent or a person,
> including with visually similar characters.  It MUST NOT be used
> in an authorization decision or as an identifier, by the
> Authorization Server or by any party it passes the nickname to;
> Section 4 says what identifies an Agent.
>
> — WAG draft-02 §10

**この条文から決まること**：`nickname` は、一意でなく、変わることがあり、ほかの Agent や人になりすませる自由な文字列です。
そのため、認可サーバーは、`nickname` を認可の判断にも、識別子としても使ってはなりません（MUST NOT）。
認可サーバーが `nickname` を渡した先も、同じです。
Agent を識別するのは `nickname` ではなく、Agent Identifier である `sub` です。
登録の方針は、認可サーバーの認可の判断そのものなので、渡す前に取り除いています。
発行するトークンとレコードに入れないのは、トークンを受け取るリソースサーバーや、イントロスペクションの呼び出し元に渡さないためです。

引いた 2 つの条文を合わせて読むと、`nickname` を認可の判断と識別に使わないことに、選ぶ余地は残りません。

## 確かめ方

experimental パッケージのテストと、apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「登録の方針で、Agent に許可するリソースとスコープを決める」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§10 の引用を、文の途中で切らずに、`nickname` の項目の全体にした。振る舞いは変えていない。
