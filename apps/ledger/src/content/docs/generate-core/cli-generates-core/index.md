---
title: "CLI が core を生成し、core を private にする"
description: maronn-oidc generate が core のソースを生成物の core/ に写し、@maronn-openid-connect/core の import を相対パスに書き換える。core は private にして、npm への公開をやめる。
status: proposed
focus: [npmCore, templates, generate, output]
---

## このページを読む目的

[対応のページ](../) の PR 3 で、CLI が core を生成物に含める方法と、core の公開をやめる方法を、コードで確かめるページです。
[前の方針](../experimental-without-core/) で、npm で公開するパッケージは core を使わなくなりました。
この方針で、生成したコードが npm の core の代わりに、生成物の中の core を使うようにします。
読んだ後は、[生成コードを更新する手段を足す](../update-generated-code/) へ進んでください。

## 判断してほしいこと

- core を生成物の `core/`（Next.js は `_oidc-provider/core/`）に置く形でよいか。
- 以前の CLI で生成した OP が、npm にある core 0.14.1 のままで動き続け、core の新しい版は出ない、という扱いでよいか。

## いま見ているところ

図の「npm の @maronn-openid-connect/core」「CLI のビルド」「maronn-oidc generate」「生成したコード」です。
今の CLI は、apps のファイルを写すときに、`@maronn-openid-connect/core` の import をそのまま残し、利用者は npm から core を入れます。
この方針の後は、CLI が core のソースも写し、生成したコードは npm の core を使いません。

## 実装

### core の import を、生成物の core/ への相対パスに書き換える

書き換えは、`extractProvider()` が import の行き先を出力の配置に合わせる `mapSpecifiers()` の中に入れます。
今は、`@maronn-openid-connect/core` をパッケージ名のまま残しています。

```ts title="packages/cli/src/generate.ts（今のコード）"
    content = mapSpecifiers(content, (specifier) => {
      if (specifier === CORE_PACKAGE) return options.corePackageName ?? CORE_PACKAGE;
      const target = resolveRelative(sourcePath, specifier, known);
```

この `CORE_PACKAGE` を、出力の `core/index.ts` への相対パスに替えます。
core のファイルも同じ書き換えに通し、Next.js の配置では、ほかのファイルと同じく拡張子の無い import にします。
生成物の直下には、core と同じ名前の `client-auth.ts` と `client-jwks-uri.ts` がすでにあるので、core は `core/` の下に置きます。

### 公開する CLI に core のソースを持たせる

公開する CLI には `packages/core` が無いので、`packages/cli/src/extract/collect.ts` が、core のソース（テストと `test-helpers.ts` を除く）を `templates/` に写します。
写すことと置き先は、`packages/cli/extract.json` の `libraries.core` に書きます。

### core を private にする

`packages/core/package.json` に `private: true` を足し、`publishConfig` を消します。
`build` と `exports` は残します。
apps/hono、apps/nextjs、packages/live-op が、今のままパッケージ名で core を import するためです。
`packages/core/src` を変えると、生成するコードが変わるので、`.github/scripts/verify-changeset-coverage.mjs` が cli の changeset を求めるようにします。

### samples とドキュメントを直す

samples の `package.json` とスクリプトから core を外し、`pnpm --filter "./samples/*" run generate` で生成し直します。
README、`packages/*/README.md`、`docs/library-document` から、core を npm から入れる説明を消します。

## 検討事項

ケースはありません。
写した core は npm の core と同じ処理をするので、OP の振る舞いは変わらないためです。

## 合意

人の確認はまだです。

## 経緯

- PR #327 で、この方針を計画として書きました。
