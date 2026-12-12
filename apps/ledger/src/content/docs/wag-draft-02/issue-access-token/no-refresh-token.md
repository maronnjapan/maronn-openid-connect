---
title: "WAG のトークンレスポンスにリフレッシュトークンを含めない"
description: WAG のトークンレスポンスに、リフレッシュトークンと ID トークンを入れないこと。
status: implemented
assessment: spec-defined
specs:
  - WAG draft-02 §5
focus: [issue]
tests:
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should issue neither a refresh token nor an ID Token, even for offline_access and openid'
  - 'apps/hono/src/oidc-provider/features/wag-draft-02/redemption.test.ts › redeemPresentedWagDraft02 › Access token › should issue a bearer access token for an Agent seen for the first time and store its record'
prs: [304]
---

## このページを読む目的

WAG のトークンレスポンスに、アクセストークンのほかに何を入れるかを決めたページです。
リフレッシュトークンを発行しないことと、Agent がトークンを得直す方法を残します。

## 判断してほしいこと

このケースは、仕様どおりと見立てて、相談せずに実装しました。
次の点を確かめてください。

- 求められたスコープに `offline_access` があっても、リフレッシュトークンを発行しないことでよいか。
- ID トークンも発行しないことでよいか。仕様は ID トークンについて書いていませんが、WAG のトークンリクエストにはエンドユーザーの認証がないので、発行しない形にしました。
- リフレッシュトークンについては、仕様が決めていて選ぶ余地がない、という見立てでよいか。

## いま見ているところ

図の「Agent のアクセストークンを発行する」です。
[方針 4](../) の「リフレッシュトークンと ID トークンを入れずに応答する」で示した、トークンレスポンスを返すコードから出てきた検討です。
このコードは、`access_token`、`token_type`、`expires_in` と、発行したスコープがあれば `scope` だけを返します。

## したこと

WAG のトークンレスポンスには、`access_token`、`token_type`（`Bearer`）、`expires_in` と、発行したスコープがあれば `scope` だけを入れます。リフレッシュトークンは、求められたスコープに `offline_access` があっても発行しません。ID トークンも発行しません。

Agent は、アクセストークンの期限が切れたら、Workload Identity Provider から新しいアサーションを得て、もう一度トークンリクエストを送ります。

## 根拠

実装しているのは、WAG のトークンレスポンスに入れるトークンです。
これを決めるには、仕様で、リフレッシュトークンを発行してよいかを確かめる必要がありました。

**なぜこの条文を引くか**：WAG のトークンリクエストを定めるのは、draft-02 §5 です。
発行してはならないトークンも、そこに書かれています。

> The Authorization Server MUST NOT
> issue refresh tokens for this grant and SHOULD NOT issue access
> tokens that outlive the assertion by a significant period ([RFC7521],
> Section 4.1).
>
> — WAG draft-02 §5

**この条文から決まること**：WAG のグラントでは、リフレッシュトークンを発行してはなりません（MUST NOT）。
例外は書かれていないので、求められたスコープに `offline_access` があっても同じです。
文の後半の、アクセストークンの有効期間は、[WAG で発行するアクセストークンの有効期間](../access-token-lifetime/) で扱います。

引いた条文から、リフレッシュトークンを発行しないことに、選ぶ余地は残りません。
ID トークンを発行しないことは、この条文ではなく、WAG のトークンリクエストにエンドユーザーの認証がないことによります。

## 確かめ方

apps/hono の `redeemPresentedWagDraft02()` のテスト（先頭の `tests` 欄）で確かめています。apps/nextjs は同じファイルを使います。OIDF Conformance Suite には、WAG の検査がありません。

## 合意

人の確認はまだです。仕様どおりと見立てたので、合意を待たずに実装しました。

## 経緯

- Workload Authorization Grant（draft-02）を実験的な機能として足す PR で、この記録を足した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、この記録を実装方針「Agent のアクセストークンを発行する」の下へ移した。このページを読む目的、判断してほしいこと、いま見ているところを足し、根拠に、条文を引く理由と条文から決まることを書き足した。振る舞い、引用、合意は変えていない。
- 同じ PR に、台帳で仕様の定めを原文で示すようにした PR #307 の main を取り込んだとき、§5 の引用を、文の途中で切らずに文の全体にした。振る舞いは変えていない。
