---
title: "CLI、地図、ドキュメント、サンプル、リリースに載せる"
description: 機能 oauth-authorization-server-metadata を、CLI の機能の一覧、地図、ライブラリのドキュメント、サンプル、changeset に載せ、WAG のメタデータのケースに追記した作業。
status: implemented
focus: [ oauth ]
---

## このページを読む目的

[方針 1](../endpoint/) と[方針 2](../document/) のコードを、利用者が CLI で生成し、ドキュメントで使い方を知り、リリースで受け取れるようにする作業を確かめるページです。
OP の振る舞いは、このページでは決めません。

## 判断してほしいこと

- サンプル（`samples/`）を再生成し、4 つのサンプルにこのエンドポイントが入ったことでよいか。[既定で生成する](../endpoint/default-generation/)ので、再生成すると入ります。
- changeset を、CLI は minor（機能を足す）、core と experimental は変えない形にしたことでよいか。

## いま見ているところ

図の「`GET /.well-known/oauth-authorization-server` で受ける」の箱を、生成物と利用者に届ける作業です。
方針 1 と 2 のコードは、`apps/hono` と `apps/nextjs` にあり、CLI はそれを雛形にして生成します。

## 実装

### CLI の機能の一覧に足す

`packages/cli/src/registry.ts` の `FEATURE_REGISTRY` の、stable の機能の最後に足しました。
`AVAILABLE_FEATURES`、`OidcFeatureConfig`、`FEATURE_KEYS` にも足し、`DEFAULT_FEATURES` は `true` にしました。
生成するコードは `@maronn-openid-connect/core` だけを使うので、`packages` は空です。

```diff lang="ts" title="packages/cli/src/registry.ts"
   { id: 'hybrid-flow', tier: 'stable', requires: ['implicit-flow'], ... },
+  { id: 'oauth-authorization-server-metadata', tier: 'stable', requires: [], packages: [], frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: '認可サーバーのメタデータ（RFC 8414）: /.well-known/oauth-authorization-server で openid-configuration と同じ文書を返す' },
   { id: 'par', tier: 'experimental', requires: [], packages: EXPERIMENTAL, ... },
```

既定の生成物にエンドポイントが一つ増えるので、エンドポイントの並びや機能の一覧を確かめていた CLI のテスト（`flow-catalog`、`flow-file`、`flow-mermaid`、`cli`、`features`）の期待を、新しい並びに直しました。

### 地図に載せる

エンドポイントの `defineEndpoint()` と、ステップの `step()` を書き、`maronn-oidc graph` と地図（`apps/map`）に載るようにしました。
地図の検査が求めるリクエストの例（`packages/test-catalog`）と、それを手元の OP に送るレシピ（`packages/live-op`）を足し、地図の変更のメモを `apps/map/changes/oauth-authorization-server-metadata.md` に書きました。

### ドキュメントに載せる

ライブラリのドキュメント（`docs/library-document` の機能の一覧と CLI のガイド）と CLI の README の、エンドポイントの表、機能のトグルの表、エンドポイントの図、Next.js の生成物のファイルの一覧に足しました。
パスは `openid-configuration` と同じくオリジンの直下で、パスを含む issuer に合わせたパスには置かないことも書きました。
ドキュメントは使い方だけを書き、ケースの判断は台帳に残しました。

### サンプルを再生成する

`samples/` は手で直さず、CLI から再生成しました（`pnpm --filter "./samples/*" run generate`）。
変わったのは、各サンプルの機能の一覧、`.maronn-openid-connect.json`、`cors: 'public'` を足した `feature.ts` と `app.ts`、新しい機能のディレクトリ（Next.js はルートグループも）です。

### WAG のメタデータのケースに追記する

[WAG の対応のメタデータのケース](../../wag-draft-02/feature-and-metadata/metadata/)は、この OP が `oauth-authorization-server` を持たないことを書いていました。
この機能を有効にした OP では、WAG のプロファイルが RFC 8414 のパスのメタデータにも載るので、そのケースの本文を直し、経緯に追記しました。
WAG の振る舞いは変えていません。

### リリースの変更を書く

`.changeset/cli-oauth-authorization-server-metadata.md` に、CLI が既定で有効な機能を足したことと、外し方を書きました。

```md title=".changeset/cli-oauth-authorization-server-metadata.md"
---
'@maronn-openid-connect/cli': minor
---

既定で有効な機能 `oauth-authorization-server-metadata` を追加した。
生成した OP が、RFC 8414 の認可サーバーのメタデータを `GET /.well-known/oauth-authorization-server` で返す。
```

## 検討事項

この方針は OP の振る舞いを決めないので、ケースはありません。
振る舞いは、方針 1 と 2 のケースで決めます。

## 合意

人の確認はまだです。

## 経緯

- この対応の PR で、この記録を足した。
- 実装したとき、「実装」をしたことに書き直した。ドキュメントには、計画にあったリバースプロキシの後ろに置くときの注意ではなく、オリジンの直下に置くことを書いた。受けるパスを改めたからである。
