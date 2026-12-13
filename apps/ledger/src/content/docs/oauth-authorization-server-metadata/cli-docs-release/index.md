---
title: "CLI、地図、ドキュメント、サンプル、リリースに載せる"
description: 機能 oauth-authorization-server-metadata を、CLI の機能の一覧、地図、ライブラリのドキュメント、サンプル、changeset に載せ、WAG のメタデータのケースに追記する作業。
status: proposed
focus: [oauth]
---

## このページを読む目的

[方針 1](../endpoint/) と[方針 2](../document/) のコードを、利用者が CLI で生成し、ドキュメントで使い方を知り、リリースで受け取れるようにする作業を確かめるページです。
OP の振る舞いは、このページでは決めません。

## 判断してほしいこと

- サンプル（`samples/`）を再生成したときに、この機能が入ることでよいか。推す案（[既定で生成する](../endpoint/default-generation/)）にすると、サンプルにもこのエンドポイントが入ります。
- changeset を、CLI は minor（機能を足す）、core と experimental は変えない形でよいか。

## いま見ているところ

図の「`/.well-known/oauth-authorization-server` で受ける」の箱を、生成物と利用者に届ける作業です。
方針 1 と 2 のコードは、`apps/hono` と `apps/nextjs` にあり、CLI はそれを雛形にして生成します。

## 実装

まだ実装していません。
既定で生成するかのケースの答えで、CLI の一覧の `tier` と、サンプルが変わるので、その答えを待ってから実装します。

### CLI の機能の一覧に足す

`packages/cli/src/registry.ts` の `FEATURE_REGISTRY` に、`oauth-authorization-server-metadata` を足します。
`OidcFeatureConfig` に `oauthAuthorizationServerMetadata` を足し、既定の値は、既定で生成するかのケースの答えに合わせます。
生成するコードは `@maronn-openid-connect/core` だけを使うので、`packages` は空です。

```diff lang="ts" title="packages/cli/src/registry.ts（予定。tier は推す案の stable）"
   { id: 'hybrid-flow', tier: 'stable', requires: ['implicit-flow'], ... },
+  { id: 'oauth-authorization-server-metadata', tier: 'stable', requires: [], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'RFC 8414 の認可サーバーのメタデータ（/.well-known/oauth-authorization-server）' },
   { id: 'par', tier: 'experimental', requires: [], packages: EXPERIMENTAL, ... },
```

### 地図に載せる

エンドポイントの `defineEndpoint()` と、ステップの `step()` を書き、`maronn-oidc graph` と地図（`apps/map`）に載るようにします。
地図の変更のメモを `apps/map/changes/oauth-authorization-server-metadata.md` に書きます。

### ドキュメントに載せる

ライブラリのドキュメント（`docs/library-document`）の機能の一覧に、この機能と、issuer にパスがあるときのパス、リバースプロキシの後ろに置くときの注意を書きます。
ドキュメントは使い方だけを書き、ケースの判断は台帳に残します。

### サンプルを再生成する

`samples/` は手で直さず、CLI から再生成します。

### WAG のメタデータのケースに追記する

[WAG の対応のメタデータのケース](../../wag-draft-02/feature-and-metadata/metadata/)は、この OP が `oauth-authorization-server` を持たないことを書いています。
この機能を有効にした OP では、WAG のプロファイルが RFC 8414 のパスのメタデータにも載るので、そのケースの経緯に追記し、本文の記述を直します。
WAG の振る舞いは変えません。

### リリースの変更を書く

`.changeset/` に、CLI が機能を足したことを書きます。

## 検討事項

この方針は OP の振る舞いを決めないので、ケースはありません。
振る舞いは、方針 1 と 2 のケースで決めます。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、この記録を足した。
