---
title: "登録した認証方式と署名方式を公開する"
description: クライアント認証に使う鍵と、OP が応答に署名する鍵の用途を区別します。
status: implemented
prs: [314]
focus: [ registration, auth ]
---

## このページを読む目的

クライアント認証に使う鍵と、OP が応答に署名する鍵の用途を区別します。

## 判断してほしいこと

登録から三つの認証用メタデータを一緒に設定してよいですか。

## いま見ているところ

[全体像](../) の入口です。クライアント登録と前段で検証した証明書を使い、[認可要求の受付](../authorize/) に進みます。

## 実装

### 認証方法の公開

```ts title="packages/experimental/src/fapi2/provider.ts"
    token_endpoint_auth_signing_alg_values_supported: assertionAlgorithms,
    introspection_endpoint_auth_signing_alg_values_supported: assertionAlgorithms,
    revocation_endpoint_auth_signing_alg_values_supported: assertionAlgorithms,
    introspection_endpoint_auth_methods_supported: methods, revocation_endpoint_auth_methods_supported: methods,
    introspection_signing_alg_values_supported: [ctx.alg],
```

三つのエンドポイントから同じ認証処理が呼び出されます。方式を別々に定義すると、照会や失効だけ値が欠けるため、一つの一覧から公開します。応答の署名用には OP の鍵から求めた方式を使います。

### 署名を検証してから使用を記録する

```ts title="packages/experimental/src/fapi2/authenticate.ts"
  const { client, assertion } = await verifiedClient(ctx, params, certificate);
  if (assertion) {
    requireValid(await firstUse(ctx, 'assertion', client.clientId, assertion.jti, assertion.expiresAt), 'invalid_client');
  }
  return client;
```

検証済みの値だけを記録します。検証と記録を同じ例外処理に含めると、ストア障害が認証失敗と区別できません。記録先の障害では内部情報を隠して 500 を返します。

## 検討事項

- [認証用の署名方式を照会と失効のメタデータにも載せる](./algorithms/) — private_key_jwt を公開する場合は、トークンの発行、照会、失効の三か所に同じ認証用の署名方式を載せます。
- [クライアントの認証に使う情報を照合する](./authentication/) — 前段が検証した証明書の DN または登録した公開鍵の署名で認証します。
- [署名アルゴリズムと鍵の種類を照合する](./signatures/) — PS256、ES256、EdDSA の Ed25519 だけを使います。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、この処理とテストを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
