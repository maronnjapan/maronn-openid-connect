---
title: "experimental と google-login が core を使わないようにする"
description: experimental が core から使う関数とクラス 13 個を internal/ に写し、型 10 個を experimental に定義する。google-login は乱数を作る関数を自分で持つ。どちらも core への依存を消す。
status: proposed
focus: [experimental, googleLogin]
---

## このページを読む目的

[対応のページ](../) の PR 2 で、npm で公開し続ける experimental と google-login から、core への依存を消す方法を、コードで確かめるページです。
[前の方針](../core-source-types/) で、core のソースは Node の型が無くても型検査が通る形になりました。
この方針では、その core から experimental が使う関数を、experimental の中に写します。
読んだ後は、[CLI が core を生成し、core を private にする](../cli-generates-core/) へ進んでください。

## 判断してほしいこと

- 写す範囲を、experimental が使う 13 個と、それらが内部で呼ぶ補助関数、JSDoc、core にあるテストにした形でよいか。
- 写したコードと core のコードが、この後に別々に直される形でよいか。core の関数を直したときは、experimental の写しも直すかを、人が確かめる必要があります。

## いま見ているところ

図の「npm の experimental」と「npm の google-login」です。
今は、どちらも core を peerDependency にしていて、experimental の 9 つのファイルと google-login の 1 つのファイルが `@maronn-openid-connect/core` を import しています。
この後の PR 3 で core の公開をやめるので、その前に、公開するパッケージが core を使わない形にします。
生成したコードは、この後も npm の experimental と google-login を import します。

## 実装

### experimental が core から使うものを internal/ に写す

experimental のテスト以外のファイルは、core から関数とクラスを 13 個、型を 10 個 import しています。

```ts title="packages/experimental/src/id-jag/issue-id-jag.ts（今の import）"
import {
  IdTokenHintError,
  TokenError,
  generateRandomString,
  isPublicTokenClient,
  resolveRefreshToken,
  validateIdTokenHint,
  validateRefreshTokenClient,
  validateRefreshTokenExpiration,
  validateRefreshTokenSession,
  validateRefreshTokenUnused,
  type AuthenticationSessionResolver,
  type JwkSet,
  type RefreshTokenInfo,
  type RefreshTokenResolver,
  type SigningKey,
  type TokenClientInfo,
  type TokenRequestParams,
} from '@maronn-openid-connect/core';
```

13 個を、内部で呼ぶ補助関数、JSDoc、core にあるテストと一緒に、`packages/experimental/src/internal/` へ写します。
元のファイルは、core の `crypto-utils.ts`、`id-token.ts`、`refresh-token-grant.ts`、`client-auth.ts`、`token-error.ts`、`error-utils.ts` の 6 つです。
`internal/` は `package.json` の `exports` に足さないので、利用者は import できません。

型 10 個（`AccessTokenInfo`、`AccessTokenResolver`、`AuthenticationSessionResolver`、`Jwk`、`JwkSet`、`RefreshTokenInfo`、`RefreshTokenResolver`、`SigningKey`、`TokenClientInfo`、`TokenRequestParams`）は、experimental の中に定義します。
生成したコードは、core の型の値を experimental の関数へ渡すので、型の形は core と同じにします。

### テストを core から切り離す

experimental のテストのうち 5 つのファイルが core を import しています。
型は experimental の中の型に替えます。
`id-jag/issue-id-jag.test.ts` が ID トークンを作るのに使う core の `generateIdToken()` は、テスト用に ID トークンに署名する関数に替えます。
core が発行した ID トークンを experimental が受け付けることは、`apps/hono/src/oidc-provider/features/id-jag/steps/dispatch-id-jag-issuance.test.ts` と `tests/e2e/specs/xaa-id-jag.spec.ts` が、この後も確かめます。

### google-login の乱数を自分で持つ

google-login が core から使うのは、`nonce.ts` の `generateRandomString()` だけです。

```ts title="packages/google-login/src/nonce.ts（今の import）"
import { generateRandomString } from '@maronn-openid-connect/core';
```

これを google-login の中の関数に替えます。

### 依存と検査を直す

- `packages/experimental/package.json` と `packages/google-login/package.json` の `peerDependencies` と `devDependencies` から core を消し、`vitest.config.ts` から core の `alias` と、到達を計る `roots` の `packages/core/src` を消します。
- experimental と google-login のファイルが core を import しないことを、`lint-core-imports.mjs` で検査します。
- `RELEASE.md`、`.github/scripts/verify-release-contract.mjs`、`.changeset/config.json` から、core を peer で参照する前提の決まりを外します。
- `apps/map/changes/` に、experimental の関数が呼ぶ先が core から `internal/` に変わったことと、その意図を書きます。

生成するコードは変わらないので、samples は生成し直しません。

## 検討事項

ケースはありません。
写したコードは core と同じ処理をするので、OP の振る舞いは変わらないためです。

## 合意

人の確認はまだです。

## 経緯

- PR 1 で、この方針を計画として書きました。
