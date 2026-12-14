---
title: "クライアントの認証に使う情報を照合する"
description: 前段が検証した証明書の SAN を照合するか、登録済みの公開鍵で署名を検証します。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - FAPI 2.0 Security Profile §5.3.2.1
focus: [ registration, auth ]
tests:
  - "apps/hono/src/oidc-provider/client-auth.test.ts › verifyPresentedClientCredential › should reject a registered method outside the configured allowlist"
  - "apps/hono/src/oidc-provider/features/mtls/certificate.test.ts › readClientCertificate › should require explicit trust in the proxy before treating a leaf as verified"
  - "apps/hono/src/oidc-provider/client-auth.test.ts › verifyPrivateKeyJwtAssertion › should reject the second use of the same assertion"
---

## このページを読む目的

クライアントの身元を、どの情報と照合するかを確認します。

## 判断してほしいこと

前段が検証した証明書の SAN を照合するか、登録済みの公開鍵で署名を検証します。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、verifyPresentedClientCredential が登録済みの方式と OP の許可リストを確認します。証明書を使う場合は前段で検証したリーフの SAN を照合します。

## したこと

前段で外部のヘッダーを除去し、証明書を検証した場合だけ trustVerifiedClientCert を有効にします。private_key_jwt では宛先に issuer を単一の文字列で指定し、アサーションの再使用も拒否します。

## 根拠

PAR とトークン発行などで、登録したクライアントを識別します。

**なぜこの条文を引くか**　認証方法を選ぶ部分です。クライアントごとに許す認証方法を確認します。

> shall authenticate clients using one of the following methods: - MTLS as specified in Section 2 of [@!RFC8705], or - `private_key_jwt` as specified in Section 9 of [@!OIDC];
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　証明書を使う認証と署名を使う認証に限ります。

**なぜこの条文を引くか**　署名を確認した後の宛先を照合します。

> shall only accept its issuer identifier value (as defined in [@RFC8414]) as a string in the `aud` claim received in client authentication assertions;
>
> — FAPI 2.0 Security Profile §5.3.2.1

**この条文から決まること**　issuer を含む配列でも拒否します。

この設定では、トークンエンドポイントの URL を宛先とするアサーションも拒否します。

## 確かめ方

前段を信頼する設定の有無による違い、許可リスト外の方式と再送したアサーションの拒否を確かめます。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
