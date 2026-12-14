---
title: "トークンの利用と失効を同じ状態で判定する"
description: API と UserInfo が、トークンの有効性と利用を許した相手をどのように照合するかを追います。
status: implemented
prs: [314]
focus: [ verification, revoke ]
---

## このページを読む目的

API と UserInfo が、トークンの有効性と利用を許した相手をどのように照合するかを追います。

## 判断してほしいこと

公開されたヘッダーだけで証明書を信頼できないことと、失効後の照会結果を確認してください。

## いま見ているところ

[トークン発行](../token/) で保存した情報が、利用時と照会時に読み出されます。最後に [試験の構成](../checks/) でこの流れを確かめます。

## 実装

### 送信者と許可された API の照合

```ts title="packages/experimental/src/fapi2/resource.ts"
    const { cnf, aud } = record.access;
    if (resource !== undefined) requireValid(resource && resource === aud);
    if ('jkt' in cnf) {
      requireValid(cnf.jkt === await verifyProof(ctx, request, value));
    } else {
      requireValid(!request.headers.has('dpop'));
      requireValid(cnf['x5t#S256'] === (await certificateBinding(certificate))['x5t#S256']);
    }
```

発行時の記録から使う方式を選びます。証明書の値は信頼する前段から渡し、利用者が指定した転送ヘッダーで代用しません。署名を確認できても、使用済みの印を保存できなければ API の呼び出しは許可しません。

### 照会と失効

```ts title="packages/experimental/src/fapi2/token.ts"
  const result = record?.access.aud === client.introspectionAudience
    ? { ...record.access, active: true, iss: ctx.issuer } : { active: false };
  const media = 'application/token-introspection+jwt';
  const accept = request.headers.get('accept');
  if (!accept?.split(',').some(item => item.split(';')[0]?.trim().toLowerCase() === media)) return respond(result);
  const jwt = await sign(ctx, {
```

照会したリソースサーバーが利用できる情報に限ります。別の宛先や失効したトークンの詳細は返しません。署名付きの応答でも同じ判定結果を使います。

## 検討事項

- [送信者が提示した証明書と発行時の証明書を照合する](./certificate/) — 信頼した前段から受け取ったリーフ証明書と発行時の証明書のハッシュを照合します。
- [DPoP の署名に含まれるアクセストークンのハッシュを照合する](./proof/) — 利用時の proof に含まれる ath と、提示されたトークンから計算した値を比較します。
- [認証した利用者の識別子を UserInfo で返す](./userinfo/) — openid の認可と送信者の証明を確認してから利用者の sub を返します。
- [JWT で返す照会結果に署名する](./introspection/) — JWT を要求された照会では、照会したクライアントを宛先にして署名します。
- [失効したトークンによるリソース利用を拒否する](./revocation/) — リソースへアクセスするたびに期限と失効状態を照合します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、この処理とテストを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
