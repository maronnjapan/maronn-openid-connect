---
title: "使った認可コードを消さずに使用済みとして残す"
description: 認可コードの再利用を見分けるために、使った認可コードのレコードを削除せず、使用済みとして残す実装。
status: implemented
focus: [find, consume]
---

## このページを読む目的

認可コードの再利用を、OP がどうやって見分けているかを読むページです。
[対応の全体](../) の図では、最初の「レコードをストアから取得する」と、最後の「消さずに使用済みにする」にあたります。
ここで残したレコードを、次の [方針 2](../reject-and-revoke/) が読んで、トークンを失効させ、リクエストを拒否します。

## 判断してほしいこと

- 使った認可コードを削除せずに残す、という実装の書き起こしが、OP に期待する振る舞いと合っているか。
- ストアを自作する利用者に、「削除せずに使用済みにする」ことを求める約束でよいか。

この方針の下に、選ぶ余地があるケースはありません。

## いま見ているところ

色を付けた 2 つの箱は、同じレコードの読み書きです。
1 回目のリクエストが「使用済みにする」でレコードに印を付け、2 回目のリクエストが「取得する」でその印を読みます。
図の「使用済みか」の分かれ道は、この 2 つがあって初めて働きます。

## 実装

### 使用済みにするのは、検証がすべて通った後

トークンエンドポイントは、認可コードの検証を 1 つの関数にまとめています。
その最後で、認可コードを使用済みにします。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts（抜粋）"
export async function validateAuthorizationCodeGrant(
  deps: Pick<ProviderDependencies, 'authCodeResolver'>,
  params: TokenRequestParams,
  authenticatedClientId: string,
): Promise<ValidatedAuthorizationCodeRequest> {
  const authorizationCodeResolver = deps.authCodeResolver;

  // `code` パラメータがあることを確かめ、提示された認可コードのレコードをストアから取得する。
  const { code, authorizationCode } = await resolveAuthorizationCode(
    params,
    authorizationCodeResolver,
  );

  // …使用済みかの確認（方針 2）、クライアント、有効期限、redirect_uri、PKCE の検証

  // 認可コードを削除せずに使用済みにし、後で再び提示されたときに再利用として検出できるようにする。
  await consumeAuthorizationCode(code, authorizationCodeResolver);

  // …検証済みのリクエストを返す
}
```

Next.js の OP にも、同じ名前の関数が同じ形であります（`apps/nextjs/src/app/_oidc-provider/endpoints/token/steps/`）。

`consumeAuthorizationCode()` は core の関数で、リゾルバの `revokeAuthorizationCode()` を呼ぶだけです。
**リゾルバ**は、core が OP の利用者に実装を求めるインターフェースで、core はこれを通してストアを読み書きします。

```ts title="apps/hono/src/oidc-provider/core/authorization-code-grant.ts"
export async function consumeAuthorizationCode(
  code: string,
  authCodeResolver: Pick<AuthorizationCodeResolver, 'revokeAuthorizationCode'>,
): Promise<void> {
  await authCodeResolver.revokeAuthorizationCode(code);
}
```

### リゾルバの約束は「削除しない」

`revokeAuthorizationCode()` という名前ですが、レコードを削除する実装は認めていません。
インターフェースの説明が、その約束と理由を書いています。

```ts title="apps/hono/src/oidc-provider/core/token-request.ts（AuthorizationCodeResolver の抜粋）"
  /**
   * 認可コードを使用済みにする。
   *
   * **実装は、レコードを削除せず、`used` を `true` に更新しなければならない**（できればアトミックに）。
   * `findAuthorizationCode` は、少なくとも認可コードの元の有効期間のあいだは、使用済みのレコードを返し続ける。
   * 有効期間を過ぎた後にレコードを消すのは構わない。
   *
   * レコードを削除せずに使用済みとして残すのは、使用済みのコードが再び提示されたことを検知するためである（OAuth 2.1 §4.1.2、RFC 9700 §4.13）。
   * …
   * レコードを削除する実装では、再提示は「見つからない」として `invalid_grant` で拒否されるだけで `revokeTokensByGrantId` は呼ばれず、漏洩したコードで発行したトークンが有効なまま残る（SHOULD に反する）。
   */
  revokeAuthorizationCode(code: string): Promise<void>;
```

削除する実装でも、2 回目のリクエストは「見つからない」として拒否されます。
違いは、拒否の前にトークンを失効させられるかどうかです。
レコードが残っていれば、OP は「存在するが使用済み」と判定でき、そのグラント ID からトークンを失効させられます。

失効を求めているのは、RFC 6749 が認可コードのセキュリティの考慮を述べる §10.5 です。

> Authorization codes MUST be short lived and single-use. If the
> authorization server observes multiple attempts to exchange an
> authorization code for an access token, the authorization server
> SHOULD attempt to revoke all access tokens already granted based on
> the compromised authorization code.
>
> — RFC 6749 §10.5

交換が複数回試みられたこと（multiple attempts）を見つけるには、1 回目に使った認可コードを覚えておく必要があります。
レコードを使用済みとして残すのは、そのためです。

### CLI が生成する OP は、ストアの consume() を呼ぶ

CLI が生成する OP では、リゾルバがストアの `consume()` を呼びます。

```ts title="apps/hono/src/oidc-provider/resolvers.ts（抜粋）"
  const authorizationCodeResolver: AuthorizationCodeResolver = {
    async findAuthorizationCode(code: string): Promise<AuthorizationCodeInfo | null> {
      return (await authCodeStore.get(code)) ?? null;
    },
    async revokeAuthorizationCode(code: string): Promise<void> {
      await authCodeStore.consume(code);
    },
    // …revokeTokensByGrantId（方針 2）
  };
```

ストアの `get()` は、使用済みの認可コードも `used: true` のレコードとして返します。
`consume()` はレコードを削除せずに使用済みにし、見つからない認可コードと使用済みの認可コードにはエラーを投げます。
そのため、同じ認可コードを提示した 2 つのリクエストのうち、トークンを受け取るのは 1 つだけになります。

## 検討事項

この方針の下にケースはありません。
使った認可コードを残すこと自体は、再利用を見分けるための手段で、仕様に従う OP の振る舞いを選ぶところではないからです。
見分けた後に何をするかには選ぶ余地があり、[方針 2](../reject-and-revoke/) のケースで扱います。

## 合意

人の確認はまだです。
実装は台帳より前からあり、この記録は、いまのコードから書き起こしました。

## 経緯

- 台帳を対応、実装方針、ケースの三段にした PR #306 で、対応の「実装の計画」の項目 1 と、いまのコードから、このページを書き起こした。実装は台帳より前からあり、変えていない。
- 根拠に原文を示すようにした PR #307 で、レコードを残す理由に、RFC 6749 §10.5 の原文を足した。実装は変えていない。
- PR #313 で、文章の書き方の規則（`skills/japanese-writing`）に合わせて、「拒否と失効を行う」を「トークンを失効させ、リクエストを拒否する」のように言い換えた。実装は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
