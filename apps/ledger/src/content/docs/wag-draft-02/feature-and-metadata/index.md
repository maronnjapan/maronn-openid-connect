---
title: "機能として、メタデータ、CLI、ドキュメントに載せる"
description: WAG のコードを実験的な機能 wag-draft-02 にまとめ、メタデータに載せる値、CLI の機能の一覧と設定のキー、experimental の入口、ドキュメントに足した実装。
status: implemented
focus: [discovery, metadata]
prs: [304]
---

## このページを読む目的

[方針 1](../token-endpoint-blocks/) から [方針 5](../explain-errors/) のコードを、利用者が CLI で生成できる実験的な機能 `wag-draft-02` にまとめるところを読むページです。
機能を有効にした OP がメタデータに何を載せるかと、CLI、experimental パッケージ、ドキュメントに何を足したかを示します。

## 判断してほしいこと

- 機能の名前、設定のキー、パッケージの入口のすべてに `wag-draft-02`（`wagDraft02`）を入れ、従っている版が名前から分かるようにする形でよいか。ドラフトが改版されたら、別の名前の機能として足す前提です。
- feature-id を設定のキーに直す変換を、ハイフンの後ろの数字も読むように直すことでよいか。これまでの feature-id の変換結果は変わりません。
- サンプル（`samples/`）では、この機能を有効にしないことでよいか。

メタデータに載せる値の判断は、「検討事項」のケースで求めます。

## いま見ているところ

図の「メタデータを返す」と「WAG のプロファイルと jwt-bearer を載せる」を扱います。
メタデータのエンドポイントは、トークンエンドポイントとは別に、有効な機能が載せる値を集めて返します。
この方針では、返す処理は変えず、機能の定義に、載せる値を書きました。
CLI とドキュメントは、図のどの箱にも当たりませんが、機能の定義と同じく、利用者がこの機能を使うための入口なので、ここにまとめました。

## 実装

### 機能の定義に、受け付けるグラントとメタデータの値を書く

機能の定義は、`feature.ts` にあります。

```ts title="apps/hono/src/oidc-provider/features/wag-draft-02/feature.ts（抜粋）"
export const wagDraft02 = defineFeature({
  id: 'wag-draft-02',
  token: { grants: [WAG_DRAFT_02_GRANT_TYPE] },
  discovery: () => ({
    // WAG draft-02 §8: this OP processes the WAG grant profile on the
    // jwt-bearer grant (which token.grants adds to grant_types_supported).
    // Which Workload Identity Providers are registered is not disclosed here.
    authorization_grant_profiles_supported: [WAG_DRAFT_02_GRANT_PROFILE],
  }),
});
```

`token.grants` に書いたグラントタイプは、メタデータの `grant_types_supported` に入ります。
方針 1 の `readWagDraft02Request()` が、jwt-bearer を受けるほかの機能を探すときも、この値を読みます。
`discovery` が返す値は、メタデータに足されます。
`authorization_grant_profiles_supported` には、`WAG_DRAFT_02_GRANT_PROFILE`（`urn:ietf:params:oauth:grant-profile:wag`）を入れます。
`id-jag` の機能も同じメタデータの項目に ID-JAG のプロファイルを入れるので、両方を有効にした OP では、2 つの値が並びます。
どの Workload Identity Provider を登録しているかは、メタデータに書きません。

### CLI の機能の一覧に足す

CLI の機能の一覧に、実験的な機能 `wag-draft-02` を足しました。

```diff lang="ts" title="packages/cli/src/registry.ts（PR #304 の差分の抜粋）"
   { id: 'id-jag', tier: 'experimental', requires: [], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'ID アサーションによる認可グラント（ID-JAG、Cross-App Access）' },
+  { id: 'wag-draft-02', tier: 'experimental', requires: [], packages: EXPERIMENTAL, frameworks: ALL_FRAMEWORKS, runtimes: ALL_RUNTIMES, summary: 'Workload Authorization Grant の認可サーバーの役割（draft-carleton-workload-authz-grant-02、個人ドラフトの第 2 版）' },
@@
-/** The OidcFeatureConfig key of a feature id: refresh-token → refreshToken. */
+/**
+ * The OidcFeatureConfig key of a feature id: refresh-token → refreshToken. The
+ * hyphen before a digit is dropped too: wag-draft-02 → wagDraft02.
+ */
 export function featureKeyOf(id: string): keyof OidcFeatureConfig {
-  return id.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase()) as keyof OidcFeatureConfig;
+  return id.replace(/-([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase()) as keyof OidcFeatureConfig;
 }
```

設定 `OidcFeatureConfig` には `wagDraft02` を足し、既定は無効（`false`）にしました。
4 つのフレームワークと 2 つのランタイムのどれでも生成できます。
`--enable wag-draft-02` を付けない生成物のコードは変わりません。

feature-id を設定のキーに直す `featureKeyOf()` は、ハイフンの後ろの英字だけを読んでいたので、`wag-draft-02` を `wagDraft-02` にしていました。
数字も読むように直し、`wagDraft02` になるようにしました。
これまでの feature-id には、ハイフンの後ろが数字のものがないので、変換結果は変わりません。
地図とテストの一覧にも同じ変換が 4 か所あり、同じように直しました（`apps/map/src/lib/model.ts`、`packages/test-catalog/src/build.ts`、`features.ts`、`premises.ts`）。

サンプル（`samples/`）は CLI から再生成しましたが、`wag-draft-02` は有効にしていません。
サンプルのメタデータは、OIDF Conformance Suite の実行の前提になっているからです。
再生成で変わったのは、機能の一覧の設定に `"wagDraft02": false` が加わったことと、トークンエンドポイントの説明（JSDoc）に、この機能があるときの振る舞いが加わったことだけです。

### experimental パッケージに入口を足す

方針 2 から 5 の検証の関数は、`@maronn-openid-connect/experimental/wag-draft-02` で公開します。

```diff lang="json" title="packages/experimental/package.json（PR #304 の差分）"
     "./token-exchange": {
       "types": "./dist/token-exchange/index.d.ts",
       "import": "./dist/token-exchange/index.js"
+    },
+    "./wag-draft-02": {
+      "types": "./dist/wag-draft-02/index.d.ts",
+      "import": "./dist/wag-draft-02/index.js"
     }
   },
```

公開する名前は、すべて `wag-draft-02`（`WagDraft02`、`WAG_DRAFT_02`）を含みます。
持つのは認可サーバーの役割だけで、Workload Authorization Grant の発行と、リソースサーバーの役割は持ちません。

### ドキュメントに載せる

ライブラリのドキュメント（`docs/library-document`）の実験的な機能に、`wag-draft-02` のページ（`src/content/docs/experimental/wag-draft-02.md`）を足し、機能の一覧とサイドバーに挙げました。

```diff lang="js" title="docs/library-document/astro.config.mjs（PR #304 の差分）"
             { label: 'Cross-App Access / ID-JAG', slug: 'experimental/id-jag' },
+            {
+              label: 'Workload Authorization Grant (draft-02)',
+              slug: 'experimental/wag-draft-02',
+            },
```

experimental パッケージの README の機能の表にも挙げました。
ドキュメントは使い方だけを書き、ケースの判断は書いていません（台帳のページにあります）。

## 検討事項

この方針の下にあるケースは 1 つです。

1. [WAG に対応する OP のメタデータ](./metadata/)：上の「機能の定義に、受け付けるグラントとメタデータの値を書く」から出てきた検討です。プロファイルの値を載せることと、そのときに jwt-bearer を載せることは、仕様が決めています。

## 合意

人の確認はまだです。
名前の付け方、`featureKeyOf()` の直し方、サンプルで有効にしないこと、ドキュメントの置き場所は、相談せずに決めました。
この方針の下のケースは、仕様どおりと見立てたので、相談していません。

## 経緯

- PR #304 で、機能の定義、CLI の機能、experimental の入口、ドキュメントを足し、サンプルを再生成した。
- 同じ PR に、台帳を三段にした PR #306 の main を取り込んだとき、対応の「実装の計画」の項目 2、12、13、17 から、このページを書き起こした。実装は変えていない。
