---
title: "送信者の証明がなければトークンを発行しない"
description: すべての発行経路で検証済み証明書か DPoP proof を確認します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
focus: [ exchange, issuance ]
tests:
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › requires issuer string, subject, times, non-replayed jti, correct purpose and registered asymmetric key"
  - "packages/experimental/src/fapi2/authenticate.test.ts › authenticate / verifyProof / protectedRecord › checks proof signature, public key, typ, HTU, method, time and JTI for DPoP at the token endpoint"
---

## このページを読む目的

クライアント認証とトークンの利用者の照合を分けて確認します。

## 判断してほしいこと

すべての発行経路で検証済み証明書か DPoP proof を確認します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) のうち、authenticate.ts の sender が発行するトークンに記録する証明を決めます。

## したこと

すべての発行経路で検証済み証明書か DPoP proof を確認します。証明書は DER のハッシュ、DPoP は公開鍵の thumbprint をトークンとともに保存します。

## 根拠

クライアントを認証できても、選択した送信者制約に必要な情報がない場合があります。

**なぜこの条文を引くか**　発行前に証明を選ぶ箇所です。認証方式だけで利用を許してよいかを確認します。

> shall only issue sender-constrained access tokens; 1. shall use one of the following methods for sender-constrained access tokens: - MTLS as described in [@!RFC8705], - DPoP as described in [@!RFC9449];
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　どちらにも結び付けられないトークンを発行しません。

認証用の公開鍵の署名だけでは、トークン利用時の送信者を確認できません。

## 確かめ方

認証用の署名だけを提示して証明書を省いた場合と、DPoP proof を付けなかった場合を確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、送信者の証明がなければトークンを発行しないケースを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
