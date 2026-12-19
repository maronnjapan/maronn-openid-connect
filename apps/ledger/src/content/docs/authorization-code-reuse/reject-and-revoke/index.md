---
title: "使用済みの認可コードは、トークンを失効させてから拒否する"
description: 使用済みの認可コードが届いたときに、同じグラントのトークンを失効させてから invalid_grant で拒否する実装と、失効がストアの任意のメソッドに依ること。
status: implemented
focus: [used, revoke, reject]
---

## このページを読む目的

使用済みの認可コードを見分けた後に、OP が何をするかを読むページです。
[方針 1](../keep-used-codes/) が残したレコードを読み、トークンを失効させてから拒否するコードを示します。
[対応の全体](../) の図では、「使用済みか」の分かれ道と、その先の「失効させる」「拒否する」にあたります。

## 判断してほしいこと

- 失効が、ストアに任意のメソッドがあるときだけ行われる、という実装の書き起こしが合っているか。
- 失効をどこまで必須にするかを、ケースとして切り出して比べることでよいか。案を選ぶのは、「検討事項」のケースのページです。

## いま見ているところ

認可コードのレコードを取得した直後の分かれ道です。
使用済みなら、ほかの検証（クライアント、有効期限、`redirect_uri`、PKCE）には進まずに、トークンを失効させてから拒否します。
未使用なら何もせず、図の右の流れへ進みます。

## 実装

### 取得した直後に、使用済みかを確かめる

トークンエンドポイントの `validateAuthorizationCodeGrant()` は、認可コードのレコードを取得した直後に、core の `validateAuthorizationCodeUnused()` を呼びます。
方針 1 で示した関数の、省いた部分です。

```ts title="apps/hono/src/oidc-provider/endpoints/token/steps/validate-authorization-code-grant.ts（抜粋）"
  // `code` パラメータがあることを確かめ、提示された認可コードのレコードをストアから取得する。
  const { code, authorizationCode } = await resolveAuthorizationCode(
    params,
    authorizationCodeResolver,
  );

  // 使用済みの認可コードなら、そのグラントから発行したトークンを失効させてから拒否する（OAuth 2.1 §4.1.2）。
  await validateAuthorizationCodeUnused(
    authorizationCode,
    authorizationCodeResolver,
  );

  // 認可コードが認証したクライアントに発行されたものであることと、有効期限が切れていないことを確かめる。
  validateAuthorizationCodeClient(authorizationCode, authenticatedClientId);
  validateAuthorizationCodeExpiration(authorizationCode);
```

この確認は、クライアントや有効期限の検証より先にあります。
使用済みなら、それらの検証には進みません。

### 失効させてから、拒否する

core の `validateAuthorizationCodeUnused()` は、使用済みのときだけ働きます。

```ts title="apps/hono/src/oidc-provider/core/authorization-code-grant.ts"
export async function validateAuthorizationCodeUnused(
  authorizationCode: Pick<AuthorizationCodeInfo, 'used' | 'grantId'>,
  authCodeResolver: Pick<AuthorizationCodeResolver, 'revokeTokensByGrantId'>,
): Promise<void> {
  const used = authorizationCode.used;
  if (!used) {
    return;
  }

  if (authCodeResolver.revokeTokensByGrantId) {
    await authCodeResolver.revokeTokensByGrantId(authorizationCode.grantId);
  }
  validateAuthorizationCodeNotUsed(used);
}
```

`used` は、方針 1 の `revokeAuthorizationCode()` が `true` にした印です。
最後の `validateAuthorizationCodeNotUsed()` が `invalid_grant` を投げるので、拒否は必ず行われます。
失効は、その前の `if` の中にあります。
リゾルバに `revokeTokensByGrantId()` があるときだけ呼び、無ければ拒否だけをします。

この 2 つの段は、RFC 6749 が認可コードの説明に書いた、次の文にあたります。
拒否が最後の `validateAuthorizationCodeNotUsed()` に、失効が `if` の中の呼び出しにあたります。

> If an authorization code is used more than
> once, the authorization server MUST deny the request and SHOULD
> revoke (when possible) all tokens previously issued based on
> that authorization code.
>
> — RFC 6749 §4.1.2

### 失効は、リゾルバの任意のメソッドに依る

`revokeTokensByGrantId()` は、リゾルバのインターフェースで任意（`?`）になっています。

```ts title="apps/hono/src/oidc-provider/core/token-request.ts（AuthorizationCodeResolver の抜粋）"
  /**
   * グラント ID が同じトークンをすべて失効させる。
   *
   * 認可コードの再利用を検知したときに、同じグラント ID のアクセストークンとリフレッシュトークンを失効させるために呼ぶ。
   * 認可サーバーは、再利用されたコードをもとに発行済みのトークンを失効させるべきである（SHOULD、OAuth 2.1 §4.1.2）。
   * このメソッドがなければ、再利用されたコードは `invalid_grant` で拒否されるが、発行済みのトークンは失効しない。
   */
  revokeTokensByGrantId?(grantId: string): Promise<void>;
```

CLI が生成する OP のリゾルバは、このメソッドを実装しています。
アクセストークンとリフレッシュトークンのストアに、グラント ID での失効を頼みます。

```ts title="apps/hono/src/oidc-provider/resolvers.ts（抜粋）"
    async revokeTokensByGrantId(grantId: string): Promise<void> {
      await accessTokenStore.revokeByGrantId(grantId);
      await refreshTokenStore.revokeByGrantId(grantId);
    },
```

したがって、生成した OP は失効まで行います。
リゾルバを自作し、このメソッドを実装しない利用者の OP は、失効させずに拒否だけします。
この「実装しなくてもよい」をそのままにするかが、次のケースの問いです。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [認可コードが 2 回使われたとき](./authorization-code-used-twice/)：上のコードの `if (authCodeResolver.revokeTokensByGrantId)` にあたる判断です。上に引いた文のとおり、拒否は MUST、失効は SHOULD です。いまのままにするか、失効を必須にするか、失効をやめるかを比べています。まだ合意していないので、合意するまでは、いまの実装を変えません。

## 合意

人の確認はまだです。
実装は台帳より前からあり、この記録は、いまのコードから書き起こしました。
ケース 1 は、まだ合意していません。

## 経緯

- 台帳を対応、実装方針、ケースの三段にした PR #306 で、対応の「実装の計画」の項目 2 から 4 と、いまのコードから、このページを書き起こした。実装は台帳より前からあり、変えていない。
- 根拠に原文を示すようにした PR #307 で、失効と拒否のコードの下に、それが実装する RFC 6749 §4.1.2 の文を引き、検討事項の言い換えをその引用に寄せた。実装は変えていない。
- PR #313 で、文章の書き方の規則（`skills/japanese-writing`）に合わせて、「失効と拒否を行う」を「トークンを失効させてから拒否する」のように言い換えた。実装と引用は変えていない。
- core を `apps/hono/src/oidc-provider/core` へ移した PR #329 で、この記録が名指す core のファイルの場所を書き換えた。振る舞いと実装は変えていない。
