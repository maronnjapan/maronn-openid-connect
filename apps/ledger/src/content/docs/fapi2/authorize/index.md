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

### 保存してよい認可要求を選ぶ

```ts title="packages/experimental/src/fapi2/authorization.ts"
  const params = client.requestObjectKeys ? await signedRequest(ctx, client, body) : body;
  requireValid(!('request' in params) && params.client_id === client.clientId);
  requireValid(params.response_type === 'code', 'unsupported_response_type');
  const mode = params.response_mode;
  requireValid(client.requireJarm ? mode === 'jwt' || mode === 'query.jwt' : mode === undefined || mode === 'query');
  const redirectUri = params.redirect_uri;
  requireValid(redirectUri && client.redirectUris?.includes(redirectUri));
```

署名を要求するクライアントでは、外側のフォームと署名済みの値を混ぜません。発行した参照値は90秒間保存し、画面を再表示しても最終決定まで消費しません。

### 登録時のクエリを保つ

```ts title="packages/experimental/src/fapi2/authorization.ts"
  const uri = record.redirectUri;
  const query = uri.indexOf('?');
  const separator = query < 0 ? '?' : query === uri.length - 1 ? '' : '&';
  const location = uri + separator + responseParams.toString();
```

URL 全体を URLSearchParams に渡すと、元の %20 が + に変わる場合があります。OP が追加するパラメーターだけを符号化し、承認と拒否の両方で同じ手順を使います。

## 検討事項

- [認証した PAR の値だけから認可を始める](./par/) — 認証した PAR で code、S256 のチャレンジ、登録した redirect_uri を求めます。
- [署名した認可要求の宛先と有効期間を調べる](./request/) — 署名に加えて宛先、開始時刻、終了時刻を検査します。
- [PAR とコード交換で同じ DPoP 鍵を使う](./binding/) — dpop_jkt と proof のどちらも受け付けます。
- [登録したリダイレクト先のクエリを保持する](./redirect/) — 絶対 URI として不正な登録は拒否し、既存のクエリを再符号化せずに結果を追加します。
- [承認と拒否の両方で認可応答に署名する](./response/) — JARM を必須にすると、成功時のコードも拒否時のエラーも署名された response に入ります。

## 合意

人の確認はまだです。

## 経緯

- [PR #314](https://github.com/maronnjapan/maronn-openid-connect/pull/314) で、この処理とテストを追加しました。関数ごとの理由は `apps/map/changes/fapi2.md` に記録しました。
