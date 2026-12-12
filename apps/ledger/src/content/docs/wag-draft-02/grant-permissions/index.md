---
title: "登録の方針で、Agent に許可するリソースとスコープを決める"
description: 検証したクレームから nickname を除いて登録の方針に渡し、方針が許可した範囲とリクエストの resource と scope を照らす実装。
status: implemented
focus: [permissions]
prs: [304]
---

## このページを読む目的

[方針 2](../verify-assertion/) で検証したクレームから、その Agent に何を許可するかを決めるところを読むページです。
登録ごとの方針 `permissions` の形と、リクエストの `resource` と `scope` を、方針が許可した範囲とどう照らすかを、コードで示します。
ここで決めたリソースとスコープで、次の [方針 4](../issue-access-token/) がアクセストークンを発行します。

## 判断してほしいこと

- 登録の方針を、アサーションのクレームを受け取って、許可するリソースとスコープを返す関数一つにする形でよいか。静的な一覧と関数の二通りの設定は持っていません。
- 方針に、クレームから `nickname` を取り除いたものを渡す形でよいか。

細かな振る舞いの判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の「登録の方針で、リソースとスコープを決める」を扱います。
手前の「クレームを検証する」までで、アサーションに一致する登録と、署名を確かめたクレームが揃っています。
ここで許可していない値を求められると、図の「エラーを返す」へ進みます。
後には、方針 4 の「アクセストークンを発行する」が続きます。

## 実装

### 方針は、クレームから許可する範囲を返す関数にする

登録の `permissions` は、検証したクレームを受け取り、その Agent に許可するスコープとリソースを返す関数です。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（WagDraft02Permissions）"
export interface WagDraft02Permissions {
  scopes: readonly string[];
  resources: readonly string[];
}
```

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/config.ts（WagDraft02RegistrationConfig）"
export interface WagDraft02RegistrationConfig extends WagDraft02Registration {
  jwks?: JwkSet;
  jwksUri?: string;
  permissions: (claims: WagDraft02Claims) => WagDraft02Permissions | Promise<WagDraft02Permissions>;
}
```

draft-02 §6.2 の例のように、`roles` のようなクレームから権限を決められます。
クレームの意味は Workload Identity Provider ごとに違うので、方針は登録ごとに持ちます。
どの Agent にも同じ範囲を許可するなら、クレームを読まずに同じ値を返す関数を書けばよいので、静的な一覧と関数の二通りの設定を持つ形は採りませんでした。
地図の OP のように、環境変数から登録を読むときは、静的な値を返す関数に直して入れます（[方針 7](../checks-and-release/)）。

### 方針に nickname を渡さない

引き換えの関数は、方針 2 で検証したクレームから `nickname` を取り除いてから、方針を呼びます。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/redemption.ts（redeemPresentedWagDraft02 の抜粋）"
    // 登録の方針が、この Agent に許可する範囲を決める（draft-02 §6.2）。
    // 方針には `nickname` を渡さない。認可の判断に使ってはならない値だからである（draft-02 §10 の MUST NOT）。
    const permissions = await registration.permissions(omitWagDraft02Nickname(claims));

    // `resource`（RFC 8707）を求め、方針が許可したリソースであることを確かめる（draft-02 §5、§7）。
    const resource = resolveWagDraft02Resource({ requested: wagRequest.resource, permitted: permissions.resources });

    // 発行するスコープを決める。求められたスコープのすべてを方針が許可していなければ、`invalid_scope` で拒否する（draft-02 §7）。
    const scope =
      resolveWagDraft02Scope({ requested: wagRequest.scope, asserted: claims.scope, permitted: permissions.scopes }) ?? [];
```

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（omitWagDraft02Nickname）"
export function omitWagDraft02Nickname(claims: WagDraft02Claims): WagDraft02Claims {
  const { nickname: _nickname, ...rest } = claims;
  return rest as WagDraft02Claims;
}
```

方針は利用者が書くコードなので、`nickname` を読まないように注意を書くだけでは、読まれることを防げません。
渡す値から取り除いておけば、方針がどう書かれても、`nickname` が認可の判断に入りません。

### リソースを決める

`resolveWagDraft02Resource()` は、リクエストの `resource` が、方針の許可したリソースの一つであることを確かめて返します。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（resolveWagDraft02Resource）"
export function resolveWagDraft02Resource(options: {
  requested: string | undefined;
  permitted: readonly string[];
}): string {
  if (options.requested === undefined) {
    throw new WagDraft02Error('invalid_target', 'platform', 'the resource parameter is required');
  }
  if (!options.permitted.includes(options.requested)) {
    throw new WagDraft02Error(
      'invalid_target',
      'administrator',
      'the agent holds no permission for the requested resource',
    );
  }
  return options.requested;
}
```

`resource` がないリクエストは、対処すべき側をプラットフォームにした `invalid_target` で拒否します。
方針が許可していないリソースは、対処すべき側を管理者にした `invalid_target` で拒否します。
返したリソースは、方針 4 で、アクセストークンの `aud` になります。

### スコープを決める

`resolveWagDraft02Scope()` は、アサーションの `scope` クレーム、リクエストの `scope` パラメータ、方針の許可したスコープの 3 つから、発行するスコープを決めます。

```ts title="packages/experimental/src/wag-draft-02/redeem-wag-draft-02.ts（resolveWagDraft02Scope）"
export function resolveWagDraft02Scope(options: {
  requested: string | undefined;
  asserted: string | undefined;
  permitted: readonly string[];
}): string[] | undefined {
  const asserted = splitScope(options.asserted);
  const requested = splitScope(options.requested);
  const notAsserted = requested.filter((value) => !asserted.includes(value));
  if (notAsserted.length > 0) {
    throw new WagDraft02Error(
      'invalid_scope',
      'platform',
      `the assertion does not assert the requested scope: ${notAsserted.join(' ')}`,
    );
  }

  const wanted = [...new Set(requested.length > 0 ? requested : asserted)];
  const notPermitted = wanted.filter((value) => !options.permitted.includes(value));
  if (notPermitted.length > 0) {
    throw new WagDraft02Error(
      'invalid_scope',
      'administrator',
      `the agent holds no permission for the requested scope: ${notPermitted.join(' ')}`,
    );
  }
  return wanted.length > 0 ? wanted : undefined;
}
```

アサーションの `scope` が、Workload Identity Provider がこのリクエストに主張するスコープです。
リクエストの `scope` は、その一部に絞るときに使えます。
求められたスコープに、方針が許可していない値が一つでもあれば拒否し、一部だけを付けて発行することはしません。
どちらにも `scope` がなければ `undefined` を返し、引き換えの関数は空の配列にして、スコープのないアクセストークンを発行します。

## 検討事項

この方針の下にあるケースは 3 つです。

1. [resource パラメータのないトークンリクエスト](./request-without-resource/)：上の「リソースを決める」から出てきた検討です。`resource` のないリクエストを拒否するかは MAY なので、`invalid_target` で拒否する案に合意しました。
2. [登録の方針が許可していない scope を求められたとき](./scope-not-permitted/)：上の「スコープを決める」から出てきた検討です。許可している分だけを発行するか、拒否するかは仕様がどちらも認めているので、`invalid_scope` で拒否する案に合意しました。
3. [アサーションに nickname があるとき](./nickname/)：上の「方針に nickname を渡さない」から出てきた検討です。`nickname` を認可の判断と識別に使ってはならないことは、仕様が決めています。

## 合意

人の確認はまだです。
方針を関数一つにする形と、`nickname` を取り除いてから渡す形は、相談せずに決めました。
相談したのは、ケース 1 と 2 だけです。

## 経緯

- PR #304 で、方針の型と、リソースとスコープを決める関数を足した。関数ごとの意図は、変更メモ `apps/map/changes/wag-draft-02.md` に書いた。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 8 から、このページを書き起こした。実装は変えていない。
