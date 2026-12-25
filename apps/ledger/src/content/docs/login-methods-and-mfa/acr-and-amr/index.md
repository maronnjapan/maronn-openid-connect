---
title: "使った方式の amr を acrResolver に渡す"
description: 済ませた方式の記録から `amr` を取り出し、認可コードと一緒に残して、ID Token の `acr` と `amr` を決める `acrResolver` に渡すようにした実装。
status: implemented
focus: [ code, token ]
prs: [345]
---

## このページを読む目的

エンドユーザーが使ったログイン方式を、ID Token の `acr` と `amr` を決める関数にどう届けるかを、コードで確かめるためのページです。
方式の記録から `amr` を取り出し、認可コードと一緒に残し、`acrResolver` に渡すまでを、処理の順に示します。
読んだ後は、`/login` を使わない 2 つの画面を扱う最後の仕組みのページ、[デバイスと CIBA の承認の前に、判定関数に聞く](../device-and-ciba/) へ進んでください。

## 判断してほしいこと

この実装方針は、人の合意を待たずに実装しました。
人の確認はまだなので、次の点を確かめてください。

- 2 つ以上の方式を済ませても、`amr` に `mfa` を自動で足さない形でよいか。`mfa` を返したい OP は、`acrResolver` が返す配列に入れます。
- 判定関数を渡していない OP では、セッションを使い回した認証のときに `amr` を渡さない形でよいか。方式の記録をセッションに残していないので、どの方式だったかが分かりません。いつも受け取りたい OP は、`{ complete: true }` だけを返す判定関数を渡します。
- デバイス認可グラントと CIBA のトークンでは、`acrResolver` に `amr` を渡さない形でよいか。

ID Token に入れる値をだれが決めるかは、2026-12-25 に会話で問い 3 として尋ね、人が選んだ案 A のとおりに実装しました。
ケース [使った方式の amr を、acrResolver に渡す](./used-methods-to-acr-resolver/) で確かめてください。

## いま見ているところ

図の 2 つの箱を扱います。

1 つ目は「認可コードを発行する」です。
手前で、エンドユーザーは求められた方式をすべて済ませ、同意しています。
この箱で、使った方式の `amr` を認可コードと一緒に残すようにしました。

2 つ目は「acr と amr を決め、ID Token を発行する」です。
クライアントが認可コードをトークンエンドポイントに送ると、OP は、残しておいた `amr` を `acrResolver` に渡します。
`acrResolver` は、OP の開発者が渡す関数で、2 つのクレームの値を返します。

## 実装

Next.js の雛形の同じファイルにも、同じ変更を加えました。
引いたコードでは、`comments.json` の説明を指す行（`// [^ID]`）を省きました。

### 方式の記録から、amr を取り出す

```ts title="apps/hono/src/oidc-provider/session.ts"
export function loginAmrOf(session: Pick<ProviderSession, 'loginMethods'>): string[] | undefined {
  if (session.loginMethods === undefined) return undefined;
  return [...new Set(session.loginMethods.flatMap(({ amr }) => amr))];
}
```

済ませた順に `amr` を並べ、同じ値は一つにまとめます。
方式の記録がなければ、空の配列ではなく `undefined` を返します。
Google ログインのように `amr` を付けない方式だけでログインすると、空の配列になります。
分けて返すので、`acrResolver` は、方式が分からないときと、`amr` のない方式だったときを見分けられます。

### 同意の画面に、方式の記録を引き継ぐ

エンドユーザーに同意を求めるときは、ログインを終えてから認可コードを発行するまでに、リクエストが分かれます。
`/consent` の `require-authenticated-subject` ステップが、トランザクションに残した方式の記録を読みます。

```ts title="apps/hono/src/oidc-provider/endpoints/consent/steps/require-authenticated-subject.ts"
  const session = (await authSessionStore.get(transactionId)) ?? undefined;
  const loginMethods = completedLoginMethodsOf(transaction);
  return session === undefined || loginMethods === undefined ? session : { ...session, loginMethods };
```

`/login` から `/consent` へは、前から `authSessionStore` がエンドユーザーを引き継いでいます。
そこに方式の記録を足す形は、採りませんでした。
SQL のストアでは `auth_users` テーブルに列を足すことになり、判定関数を使わない OP にも移行が要るからです。
トランザクションは、JSON の列に書く部分があるので、列を足さずに済みます。

### 認可コードと一緒に残す

```ts title="apps/hono/src/oidc-provider/endpoints/consent/steps/issue-authorization-code.ts"
  const authCodeData = await createAuthorizationCode({
    authorizationResponse: { ...responseParams, scope: grantedScope },
    subject: session.subject,
    authTime: session.authTime,
    loginAmr: loginAmrOf(session),
    sessionId: session.sessionId,
    ttlSeconds: config.authorizationCodeTtl,
  });
```

認可コードのレコードに、省略できるメンバー `loginAmr` を足しました。
セッションを使い回し、画面を出さずに認可コードを発行するステップ（認可エンドポイントの `issue-authorization-code`）にも、同じ行を足しています。
SQL のストアは、このレコードを JSON の列に書くので、テーブルは変わりません。

### acrResolver に渡す

トークンエンドポイントの `resolve-acr-amr` ステップは、認可コードから読んだ `loginAmr` を、core の `resolveAcrAmr()` に渡します。

```ts title="apps/hono/src/oidc-provider/core/token-response.ts"
  const result = await acrResolver({
    userId: subject,
    clientId,
    requestedAcrValues: selectRequestedAcrValues(requestedAcrValues, claims),
    ...(loginAmr === undefined ? {} : { amr: loginAmr }),
  });

  return { acr: result?.acr, amr: result?.amr };
```

`acrResolver` の引数に、省略できるメンバー `amr` が増えます。
いま動いている OP の `acrResolver` は、書き換えなくても同じ値を返します。

### インプリシットフローとハイブリッドフローでも渡す

認可エンドポイントから ID Token を返す 2 つのフローでは、発行するその場で `loginAmrOf(session)` を渡します。

```ts title="apps/hono/src/oidc-provider/features/hybrid-flow/tokens.ts"
  const loginAmr = loginAmrOf(session);
  const { acr, amr } = await resolveImplicitAcrAmr(deps, {
    subject: session.subject,
    clientId: responseParams.clientId,
    acrValues: responseParams.acrValues,
    claims: responseParams.claims,
    loginAmr,
  });
```

ハイブリッドフローでは、同じ `loginAmr` を認可コードにも残します。
認可エンドポイントとトークンエンドポイントで発行する 2 つの ID Token が、同じ方式から決まるようにするためです。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [使った方式の amr を、acrResolver に渡す](./used-methods-to-acr-resolver/)：上の「acrResolver に渡す」で、届いた `amr` をそのまま ID Token に入れるか、関数に任せるかから出てきた検討です。仕様は、`amr` を入れるかを任意としています。いまある OP の ID Token が変わるかどうかに関わるので問い 3 として尋ね、関数に任せる案 A を人が選びました。

`amr` の取り出し方と、認可コードまで引き継ぐ場所は、クライアントから見える振る舞いを変えないので、ケースにしていません。

## 合意

人の確認はまだです。

## 経緯

- PR #345 で、記録を足し、実装した。
