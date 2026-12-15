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

登録したクライアントに許す方式と、OP が各エンドポイントで受け付ける方式を区別できていますか。

## いま見ているところ

[全体像](../) の入口です。クライアント登録と前段で検証した証明書を使い、[認可要求の受付](../authorize/) に進みます。

## 実装

### 認証方法を公開する

```ts title="apps/hono/src/oidc-provider/endpoints/discovery/steps/build-metadata.ts"
  const allowed = config.allowedClientAuthMethods;
  if (allowed) {
    const methods = (merged.token_endpoint_auth_methods_supported as string[]).filter(method => allowed.includes(method));
    for (const endpoint of ['token', 'introspection', 'revocation']) {
      const name = endpoint + '_endpoint_auth_methods_supported';
      if (name in merged) merged[name] = methods;
    }
  }
```

各機能が候補を出した後で、OP が許す認証方式に絞ります。トークンの発行、照会、失効で同じ条件を公開します。アサーションの署名方式と、OP が応答に署名する方式には別の設定を使います。

### 登録済みの方式を制限する

```ts title="apps/hono/src/oidc-provider/client-auth.ts"
  const allowed = deps.config.allowedClientAuthMethods;
  if (allowed && !allowed.includes(presented.method)) {
    throw new TokenError(TokenErrorCode.InvalidClient, 'Unsupported authentication method');
  }
```

登録と OP の設定の両方が許す方式で認証します。CLI は tls_client_auth と private_key_jwt を選びます。証明書の検証は前段、SAN と登録情報の照合は OP で行います。

## 検討事項

- [認証用の署名方式を照会と失効のメタデータにも載せる](./algorithms/) — private_key_jwt を公開する場合は、トークンの発行、照会、失効の三か所に同じ認証用の署名方式を載せます。
- [クライアントの認証に使う情報を照合する](./authentication/) — 前段が検証した証明書の SAN を照合するか、登録済みの公開鍵で署名を検証します。
- [署名アルゴリズムと鍵の種類を照合する](./signatures/) — PS256、ES256、EdDSA の Ed25519 だけを使います。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で既存の OP に設定を反映し、生成した OP の処理に沿って実装例と確認方法を更新しました。
