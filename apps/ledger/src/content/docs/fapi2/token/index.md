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

### 発行時の検査を共有する

```ts title="packages/experimental/src/fapi2/token.ts"
  const cnf = await sender(ctx, client, request, certificate);
  const grant = type === 'authorization_code' ? await exchangeCode(ctx, client, params, cnf)
    : type === 'refresh_token' ? await refresh(ctx, client, params)
    : clientCredentials(client, params.scope);
  requireValid(grant.scope.every(s => client.scopes.includes(s)), 'invalid_scope');
  const { access, value } = await createAccess(ctx, client, grant, cnf);
```

送信者の照合を各方式の内側だけに書くと、更新時に検査が抜けるおそれがあります。どの方式も発行前に通る位置で照合します。

### コードを一度だけ消費する

```ts title="packages/experimental/src/fapi2/token.ts"
  if (!await lookup<Code>(ctx, 'code', params.code, true)) {
    await ctx.store.take(family);
    throw new ProtocolError('invalid_grant');
  }
```

読み出した後で削除する方式では、別のサーバーから同時に引き換えられます。共有ストアで取得と削除を一度に実行し、二度目の使用では同じ認可に属するトークンを無効にします。

## 検討事項

- [引き換え済みの認可コードを拒否する](./code/) — コードを取得すると同時に削除し、最初の交換だけを受け付けます。
- [送信者の証明がなければトークンを発行しない](./sender/) — すべての発行経路で検証済み証明書か DPoP proof を確認します。
- [更新時に認可の範囲を広げない](./refresh/) — 認証したクライアントの更新トークンであることを確認し、元の認可の範囲内でだけ更新します。
- [利用者のいないクライアントにアクセストークンを発行する](./credentials/) — 認証した機密クライアントだけにアプリケーション用のトークンを発行します。
- [利用者の認証結果を署名して返す](./identity/) — OP の鍵で ID トークンに署名し、要求で受け取った nonce を反映します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、この処理とテストを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
