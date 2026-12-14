---
title: "登録したリダイレクト先のクエリを保持する"
description: 絶対 URI として不正な登録は拒否し、既存のクエリを再符号化せずに結果を追加します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 6749 §3.1.2
focus: [ par, decision ]
tests:
  - "packages/experimental/src/fapi2/provider.test.ts › createFapi2Provider — FAPI 2.0 OP Final › retains the exact registered query on approval and denial for both response modes"
  - "packages/experimental/src/fapi2/provider.test.ts › createFapi2Provider — FAPI 2.0 OP Final › rejects callbacks that need URL parser repair before becoming absolute HTTPS URIs"
---

## このページを読む目的

クライアントが登録した宛先と OP が結果を追加する部分の境目を確認します。

## 判断してほしいこと

絶対 URI として不正な登録は拒否し、既存のクエリを再符号化せずに結果を追加します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、provider.ts の checkUrl で登録時に検査した URL に、authorization.ts の redirect で結果が追加されます。

## したこと

絶対 URI として不正な登録は拒否し、既存のクエリを再符号化せずに結果を追加します。空白の %20、値のない項目、繰り返した項目も元のまま残します。

## 根拠

認可が終わると、登録された URL に結果を付けてブラウザーを戻します。

**なぜこの条文を引くか**　登録時の URL と応答の宛先を扱う部分です。クエリを付ける前の形式と残す内容を確認します。

> The redirection endpoint URI MUST be an absolute URI as defined by [RFC3986] Section 4.3. The endpoint URI MAY include an "application/x-www-form-urlencoded" formatted (per Appendix B) query component ([RFC3986] Section 3.4), which MUST be retained when adding additional query parameters. The endpoint URI MUST NOT include a fragment component.
>
> — RFC 6749 §3.1.2

**この条文から決まること**　元のクエリを保持し、絶対 URI を使います。

クエリを解析して再構築する必要はありません。元の文字列を使えば、値の並びや符号化も保たれます。

## 確かめ方

通常応答と JARM の各承認・拒否で、応答の Location が登録値に続いて始まることを文字列で比較します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、登録したリダイレクト先のクエリを保持するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
