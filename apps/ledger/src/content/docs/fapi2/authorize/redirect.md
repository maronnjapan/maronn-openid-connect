---
title: "登録したリダイレクト先のクエリを保持する"
description: PAR では不正な戻り先を拒否し、既存のクエリを再符号化せずに結果を追加します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 6749 §3.1.2
focus: [ par, decision ]
tests:
  - "apps/hono/src/oidc-provider/endpoints/authorize/response-mode.test.ts › plainQueryResponse › should retain the original encoding of a registered query"
  - "apps/hono/src/oidc-provider/features/par/endpoints/par/steps/validate-request.test.ts › validatePushedRequest › should enforce HTTPS redirect and response mode requirements before returning a request URI"
---

## このページを読む目的

クライアントが登録した宛先と OP が結果を追加する部分の境目を確認します。

## 判断してほしいこと

PAR では不正な戻り先を拒否し、既存のクエリを再符号化せずに結果を追加します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、PAR の isHttpsCallback で宛先を検査し、応答時に core の appendAuthorizationResponse で結果を追加します。

## したこと

PAR では不正な戻り先を拒否し、既存のクエリを再符号化せずに結果を追加します。空白の %20、値のない項目、繰り返した項目も元のまま残します。

## 根拠

認可が終わると、登録された URL に結果を付けてブラウザーを戻します。

**なぜこの条文を引くか**　登録時の URL と応答の宛先を扱う部分です。クエリを付ける前の形式と残す内容を確認します。

> The redirection endpoint URI MUST be an absolute URI as defined by [RFC3986] Section 4.3. The endpoint URI MAY include an "application/x-www-form-urlencoded" formatted (per Appendix B) query component ([RFC3986] Section 3.4), which MUST be retained when adding additional query parameters. The endpoint URI MUST NOT include a fragment component.
>
> — RFC 6749 §3.1.2

**この条文から決まること**　元のクエリを保持し、絶対 URI を使います。

クエリを解析して再構築する必要はありません。元の文字列を使えば、値の並びや符号化も保たれます。

## 確かめ方

通常の応答で登録時の %20 や重複した項目が保持されることと、PAR が HTTP の戻り先や不正な形式を拒否することを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
