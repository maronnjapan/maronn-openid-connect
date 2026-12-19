---
title: "PAR を検証してから利用者の判断を取り込む"
description: 署名済みの要求からどの値を使い、登録された宛先にどの形式で返すかを示します。
status: implemented
prs: [314]
focus: [ par, decision ]
---

## このページを読む目的

署名済みの要求からどの値を使い、登録された宛先にどの形式で返すかを示します。

## 判断してほしいこと

ログインや同意を処理するアプリと、OP が検証する値の分担でよいですか。

## いま見ているところ

[クライアント認証](../register/) を終えた要求を検査します。利用者が同意した場合は [コード交換](../token/) へ進みます。

## 実装

### 署名の内側の値を使う

```ts title="apps/hono/src/oidc-provider/features/par/endpoints/par/steps/authenticate-client.ts"
    const pushedParams = await resolvePushedRequestObject(requestParams, {
      clientId, issuer: deps.config.issuer,
      supportedSigningAlgs: [...algorithms],
      ...(registered.requestObjectSigningAlg ? { requiredSigningAlg: registered.requestObjectSigningAlg } : {}),
      loadJwks: ({ kid }) => keys.findClientKeys(clientId, 'request_object', { kid }),
    });
    return { clientId, pushedParams };
```

JAR を選んだ場合、認証したクライアントの鍵で署名を検証します。発行者、宛先と有効期間を確かめてから、通常の PAR と同じ戻り先や PKCE の検査に進みます。

### 同意前に開き直した要求を一度だけ消費する

```ts title="apps/hono/src/oidc-provider/features/par/pending.ts"
        const record = await store.consume(uri);
        if (!record || record.clientId !== transaction.clientId) throw new Error('The pushed request has ended');
```

参照値の有効期間は60秒です。認可の完了時に参照値を消費するので、期限内であれば同意前に開き直せます。複数のプロセスで動かす際は、共有ストアで消費を一度に限る必要があります。

### 登録時のクエリを保つ

```ts title="apps/hono/src/oidc-provider/core/authorization-request.ts"
export function appendAuthorizationResponse(redirectUri: string, parameters: URLSearchParams): string {
  const url = new URL(redirectUri);
  if (url.hash || redirectUri.includes('#')) throw new TypeError('Unexpected fragment in redirect URI');
  const [base, ...parts] = redirectUri.split('?');
  const query = parts.join('?');
  const existing = query ? query.split('&').filter(field => {
    const name = new URLSearchParams(field).keys().next().value;
    return name === undefined || !parameters.has(name);
  }) : [];
  return base + '?' + [...existing, parameters.toString()].join('&');
}
```

元のクエリをすべて再符号化すると %20 が + に変わる場合があります。通常の応答と JARM のどちらでも、追加するパラメーターだけを符号化します。

## 検討事項

- [認証した PAR の値だけから認可を始める](./par/) — 認証した PAR で code、S256 のチャレンジ、登録した redirect_uri を求めます。
- [署名した認可要求の宛先と有効期間を調べる](./request/) — 署名に加えて宛先、開始時刻、終了時刻を検査します。
- [PAR とコード交換で同じ DPoP 鍵を使う](./binding/) — dpop_jkt と proof のどちらも受け付けます。
- [登録したリダイレクト先のクエリを保持する](./redirect/) — PAR では不正な戻り先を拒否し、既存のクエリを再符号化せずに結果を追加します。
- [承認と拒否の両方で認可応答に署名する](./response/) — JARM を必須にすると、成功時のコードも拒否時のエラーも署名された response に入ります。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で既存の OP に設定を反映し、生成した OP の処理に沿って実装例と確認方法を更新しました。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
