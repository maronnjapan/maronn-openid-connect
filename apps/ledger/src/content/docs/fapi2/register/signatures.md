---
title: "署名アルゴリズムと鍵の種類を照合する"
description: PS256、ES256、EdDSA の Ed25519 だけを使います。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.4.1
focus: [ registration, auth ]
tests:
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › selects a compatible PS256 key among duplicate kids for both JAR and client assertions"
  - "packages/experimental/src/fapi2/authorization.test.ts › push / authorize / exchangeCode › rejects unsigned, tampered, expired and misdirected JAR and JARM downgrades"
---

## このページを読む目的

署名検証に使える方式と鍵を確認します。

## 判断してほしいこと

PS256、ES256、EdDSA の Ed25519 だけを使います。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、jose.ts の verifySignature では、署名方式と鍵の種類を照合してから署名を確かめます。

## したこと

PS256、ES256、EdDSA の Ed25519 だけを使います。複数の候補が同じ kid を持つ場合は、用途と鍵種を調べ、署名が一致するかを確かめます。

## 根拠

クライアントや OP が署名する JWT には、署名方式ごとに使える鍵があります。

**なぜこの条文を引くか**　署名を検証する前に鍵と署名方式を選ぶ部分です。許される方式を確認します。

> Authorization servers, clients, and resource servers when creating or processing JWTs shall  1. adhere to [@!RFC8725]; 2. use `PS256`, `ES256`, or `EdDSA` (using the `Ed25519` variant) algorithms; and 3. not use or accept the `none` algorithm.
>
> — FAPI 2.0 Security Profile §5.4.1

**この条文から決まること**　署名を省略する方式を選択肢に含めません。

通常の OP で使える RS256 をここで候補に加えると、列挙された方式の範囲を超えます。

## 確かめ方

同じ kid の暗号化用の鍵や異種の鍵の後に有効な署名鍵を置き、署名の一致を確かめます。署名なしの要求も検査します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、署名アルゴリズムと鍵の種類を照合するケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
