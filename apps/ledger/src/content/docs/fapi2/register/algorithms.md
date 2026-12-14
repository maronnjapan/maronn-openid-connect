---
title: "認証用の署名方式を照会と失効のメタデータにも載せる"
description: private_key_jwt を公開する場合は、トークンの発行、照会、失効の三か所に同じ認証用の署名方式を載せます。
status: implemented
prs: [314]
assessment: spec-defined
specs:
  - RFC 8414 §2
focus: [ registration, auth ]
tests:
  - "apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.test.ts › buildDiscoveryMetadata › should advertise only the allowed client authentication and response signing methods"
---

## このページを読む目的

クライアント認証用の署名方式と、照会結果に署名する方式の違いを確認します。

## 判断してほしいこと

private_key_jwt を公開する場合は、トークンの発行、照会、失効の三か所に同じ認証用の署名方式を載せます。この扱いが引用した条文から決まるという読み方でよいですか。

## いま見ているところ

[実装方針](../) の中で、buildDiscoveryMetadata が各機能のメタデータをまとめ、OP が受け付ける認証方式に絞ります。

## したこと

発行、照会、失効の各エンドポイントは、設定で許可した認証方式を公開します。private_key_jwt の署名方式は ES256 と PS256、OP が照会結果に署名する方式は ES256 に設定します。

## 根拠

クライアントは、アサーションを署名するときに各エンドポイントのメタデータを読みます。

**なぜこの条文を引くか**　失効時に使える方式を登録する箇所です。認証方式の一覧から署名方式も必要になる条件を読みます。

> revocation_endpoint_auth_signing_alg_values_supported OPTIONAL. JSON array containing a list of the JWS signing algorithms ("alg" values) supported by the revocation endpoint for the signature on the JWT [JWT] used to authenticate the client at the revocation endpoint for the "private_key_jwt" and "client_secret_jwt" authentication methods. This metadata entry MUST be present if either of these authentication methods are specified in the "revocation_endpoint_auth_methods_supported" entry. No default algorithms are implied if this entry is omitted. The value "none" MUST NOT be used.
>
> — RFC 8414 §2

**この条文から決まること**　失効の認証方法に private_key_jwt を含めたら、署名方式も明記します。

**なぜこの条文を引くか**　照会の一覧にも同じ条件があるかを確認します。

> introspection_endpoint_auth_signing_alg_values_supported OPTIONAL. JSON array containing a list of the JWS signing algorithms ("alg" values) supported by the introspection endpoint for the signature on the JWT [JWT] used to authenticate the client at the introspection endpoint for the "private_key_jwt" and "client_secret_jwt" authentication methods. This metadata entry MUST be present if either of these authentication methods are specified in the "introspection_endpoint_auth_methods_supported" entry. No default algorithms are implied if this entry is omitted. The value "none" MUST NOT be used.
>
> — RFC 8414 §2

**この条文から決まること**　照会でもクライアント認証用の署名方式を明記します。

トークン発行用の一覧だけを公開すると、照会と失効のどちらでも認証方法の宣言と署名方式の宣言がそろいません。

## 確かめ方

許可リストに含まれない方式が公開されず、ID トークンと署名付き UserInfo に設定した方式が表示されることを確かめます。公式スイートでは照会と失効のメタデータも確認します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、既存の OP の処理とテストに沿ってこのケースを記録しました。
