---
title: "コード交換とトークン発行の条件を共有する"
description: 対話を伴う認可、更新、Client Credentials のどこで送信者が確かめられるかを示します。
status: implemented
prs: [314]
focus: [ exchange, issuance ]
---

## このページを読む目的

対話を伴う認可、更新、Client Credentials のどこで送信者が確かめられるかを示します。

## 判断してほしいこと

コードの重複使用やストアの障害があっても、発行済みの認可を誤って有効に戻さない処理になっていますか。

## いま見ているところ

[認可の結果](../authorize/) または認証したクライアントの要求からトークンが発行されます。次に [利用時の検証](../resource/) を説明します。

## 実装

### 発行前に送信者の制約を確かめる

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/require-sender-constraint.ts"
  if (deps.config.requireSenderConstrainedAccessTokens && tokenBinding === undefined) {
    throw new TokenError(
      TokenErrorCode.InvalidRequest,
      'This authorization server issues only sender-constrained access tokens: send a DPoP proof or use a client certificate',
    );
  }
  return tokenBinding;
```

コード交換、更新、Client Credentials の分岐より前に確かめます。認証の方法と、発行するアクセストークンに結び付ける証明書や DPoP 鍵は別々に選べます。

### 使用済みのコードを検出する

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts"
  await validateAuthorizationCodeUnused(
    authorizationCode,
    authorizationCodeResolver,
  );
```

使用済みならその認可から発行したトークンを失効させ、交換を拒否します。未使用ならクライアント、期限、戻り先、PKCE を確かめ、consumeAuthorizationCode で使用済みにします。

## 検討事項

- [引き換え済みの認可コードを拒否する](./code/) — 検証したコードを使用済みにし、二度目の交換を拒否します。
- [送信者の証明がなければトークンを発行しない](./sender/) — すべての発行経路で検証済み証明書か DPoP proof を確認します。
- [更新時に認可の範囲を広げない](./refresh/) — 認証したクライアントの更新トークンであることを確認し、元の認可の範囲内でだけ更新します。
- [利用者のいないクライアントにアクセストークンを発行する](./credentials/) — 認証した機密クライアントだけにアプリケーション用のトークンを発行します。
- [利用者の認証結果を署名して返す](./identity/) — OP の鍵で ID トークンに署名し、要求で受け取った nonce を反映します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で既存の OP に設定を反映し、生成した OP の処理に沿って実装例と確認方法を更新しました。
