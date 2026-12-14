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

### 証明書の値を照合する

```ts title="apps/hono/src/oidc-provider/features/mtls/steps/verify-certificate-bound-access-token.ts"
  const boundThumbprint = readCertificateThumbprint(tokenInfo);
  if (boundThumbprint === undefined) return;
  try {
    validateCertificateBoundAccessToken(boundThumbprint, await readClientCertificate(input));
  } catch (error) {
    throw userInfoEndpointErrorOf(error);
  }
```

発行時に証明書を指定したトークンは、そのリーフ証明書のハッシュと照合します。DPoP の場合は公開鍵の指紋に加え、要求先とメソッド、トークンのハッシュを検査します。試験用 API でも既存の検証処理を呼びます。

### 開示できる情報に絞ってから署名する

```ts title="apps/hono/src/oidc-provider/features/jwt-introspection-response/steps/sign-response.ts"
  const restrictedResponse = restrictIntrospectionResponseToCaller(
    introspection,
    authenticatedClientId,
  );
  const signingAlg = deps.config.introspectionSigningAlg;
  const introspectionSigningKey = selectSigningKeyByAlg(deps.signingKeys, signingAlg);
  const responseJwt = await createIntrospectionResponseJwt({
    issuer: deps.config.issuer,
    audience: authenticatedClientId,
    introspection: restrictedResponse,
    signingKey: introspectionSigningKey,
    signingAlg,
  });
```

呼び出し元に開示できないトークンや失効したトークンの詳細は返しません。JWT を要求された場合は照会元を宛先にして署名します。実際の API では対象のリソースやスコープの判定も必要です。

## 検討事項

- [送信者が提示した証明書と発行時の証明書を照合する](./certificate/) — 信頼した前段から受け取ったリーフ証明書と発行時の証明書のハッシュを照合します。
- [DPoP の署名に含まれるアクセストークンのハッシュを照合する](./proof/) — 利用時の proof に含まれる ath と、提示されたトークンから計算した値を比較します。
- [認証した利用者の識別子を UserInfo で返す](./userinfo/) — openid の認可と送信者の証明を確認してから利用者の sub を返します。
- [JWT で返す照会結果に署名する](./introspection/) — JWT を要求された照会では、照会したクライアントを宛先にして署名します。
- [失効したトークンによるリソース利用を拒否する](./revocation/) — リソースへアクセスするたびに期限と失効状態を照合します。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で既存の OP に設定を反映し、生成した OP の処理に沿って実装例と確認方法を更新しました。
