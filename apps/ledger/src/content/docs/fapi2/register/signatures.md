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
  - "apps/hono/src/oidc-provider/core/crypto-utils.test.ts › PS256 verification › should accept only explicit PS256 keys and the SHA-256 salt length"
  - "apps/hono/src/oidc-provider/features/dpop/proof.test.ts › verifyDpopRequestProof › should give the JWK Thumbprint of the key that signed a PS256 proof"
---

## このページを読む目的

署名検証に使える方式と鍵を確認します。

## 判断してほしいこと

PS256、ES256、EdDSA の Ed25519 だけを使います。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、core の importJwkForJwsVerification と verify が署名方式に合わせて検証鍵と検証条件を選びます。

## したこと

JAR とクライアントアサーションでは ES256 または PS256、OP の応答では ES256 を選びます。DPoP ではさらに Ed25519 を利用できます。PS256 の検証には方式を明記した 2048 ビット以上の RSA 鍵を使います。

## 根拠

クライアントや OP が署名する JWT には、署名方式ごとに使える鍵があります。

**なぜこの条文を引くか**　署名を検証する前に鍵と署名方式を選ぶ部分です。許される方式を確認します。

> Authorization servers, clients, and resource servers when creating or processing JWTs shall  1. adhere to [@!RFC8725]; 2. use `PS256`, `ES256`, or `EdDSA` (using the `Ed25519` variant) algorithms; and 3. not use or accept the `none` algorithm.
>
> — FAPI 2.0 Security Profile §5.4.1

**この条文から決まること**　署名を省略する方式を選択肢に含めません。

通常の OP で使える RS256 をここで候補に加えると、列挙された方式の範囲を超えます。

## 確かめ方

PS256 の指定を外した鍵やソルト長の異なる署名では失敗し、正しい署名では検証が通ることを確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
