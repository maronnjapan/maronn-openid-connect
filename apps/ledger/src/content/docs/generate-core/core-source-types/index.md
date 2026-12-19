---
title: "core のソースを、写しても型検査が通る形にする"
description: core の crypto-utils.ts と signing-key.ts の型を node:crypto からグローバルの型に替え、core の型検査を DOM の型だけで行い、core が自分のファイルだけを相対パスで import することを lint で検査する。
status: implemented
focus: [ source ]
prs: [327]
---

## このページを読む目的

[対応のページ](../) の PR 1 で、core のソースをどう直すかを、コードで確かめるページです。
PR 3 で core のソースを生成物に写したときに、利用者の tsconfig でも型検査が通るように、先に core を直します。
読んだ後は、[experimental と google-login が core を使わないようにする](../experimental-without-core/) へ進んでください。

## 判断してほしいこと

- core の tsconfig から Node の型を外し、DOM の型だけで型検査する形でよいか。手順書（`docs/plan-generate-core.md`）は `lib` に型を足すことだけを書いていましたが、core が Node の API を使ったときに core の型検査で落ちるように、Node の型も外しました。
- experimental の tsconfig にも DOM の型を足した形でよいか。足さないと、core の型宣言の `JsonWebKey` などが experimental の型検査で解決されず、そうした型を引数に取る core の関数に何を渡しても型検査が通ってしまいます。
- core の import の検査を、新しい lint（`.github/scripts/lint-core-imports.mjs`）にした形でよいか。

## いま見ているところ

図の「core のソース」です。
PR 1 のときは `packages/core/src` にあり、PR 3 で `apps/hono/src/oidc-provider/core/` へ移しました。
この後の PR 3 で、CLI がこのソースを生成物に写します（[CLI が core を生成し、core のパッケージを消す](../cli-generates-core/)）。
写した core は、利用者の tsconfig で型検査されます。
今の core は、自分の tsconfig でビルドした `dist/` を配っているので、利用者の tsconfig で型検査されたことがありません。

手順書を書くときに試したところ、core の 2 つのファイルが型を `node:crypto` から取っているせいで、次の 2 つのエラーが出ました。

- Node の型を入れていない `samples/hono-cloudflare` で、`Cannot find name 'node:crypto'` になる。
- DOM の型を入れている `samples/express-flyio` と `samples/nextjs-vercel` で、`crypto.subtle.importKey('jwk', ...)` がオーバーロードに合わない。Node の `webcrypto.JsonWebKey` と DOM の `JsonWebKey` が、別の型として比べられるためです。

## 実装

### 型を node:crypto からグローバルの型に替える

`crypto-utils.ts` と `signing-key.ts` から `import type { webcrypto } from 'node:crypto'` を消し、`webcrypto.<型>` をグローバルの型に替えます。
替えるのは型の注釈だけです。

```diff lang="ts" title="packages/core/src/crypto-utils.ts（抜粋）"
-import type { webcrypto } from 'node:crypto';
-
 /**
  * 文字列に秘密鍵で署名し、署名を base64url で返す。
@@
-  let signParams: webcrypto.AlgorithmIdentifier | webcrypto.EcdsaParams;
+  let signParams: AlgorithmIdentifier | EcdsaParams;
@@
 export function extractAlgorithmParamsFromJwk(
-  jwk: webcrypto.JsonWebKey
-): webcrypto.RsaHashedImportParams | webcrypto.EcKeyImportParams {
+  jwk: JsonWebKey
+): RsaHashedImportParams | EcKeyImportParams {
@@
 export async function importJwkForJwsVerification(
-  jwk: webcrypto.JsonWebKey,
+  jwk: JsonWebKey,
   alg: string,
 ): Promise<CryptoKey> {
```

```diff lang="ts" title="packages/core/src/signing-key.ts"
-import type { webcrypto } from 'node:crypto';
 import { getJwaAlgorithm, rsaModulusBitLength } from './crypto-utils.js';

 export interface SigningKey {
   privateKey: CryptoKey;
-  publicJwk: webcrypto.JsonWebKey;
+  publicJwk: JsonWebKey;
   keyId: string;
 }
```

替えた型は、`AlgorithmIdentifier`、`EcdsaParams`、`RsaPssParams`、`EcKeyAlgorithm`、`RsaHashedKeyAlgorithm`、`RsaHashedImportParams`、`EcKeyImportParams`、`KeyUsage`、`JsonWebKey` の 9 つです。
`tsc` が出力する JavaScript は、36 のファイルのどれも、替える前とバイト単位で同じでした。
変わるのは、型宣言の `crypto-utils.d.ts` と `signing-key.d.ts` だけです。

### core の型検査を、DOM の型だけで行う

グローバルの `JsonWebKey` などは、TypeScript の `lib` の DOM にあり、Node の型（`@types/node`）にはありません。
core の tsconfig の `lib` に DOM を足し、`types` から Node を外します。

```diff lang="jsonc" title="packages/core/tsconfig.json"
+    // DOM は、Web 標準の API（fetch、URL、crypto.subtle など）と、Web Crypto の
+    // 型（JsonWebKey、CryptoKey、RsaHashedImportParams など）の型を持つ。
     "lib": [
-      "ES2022"
+      "ES2022",
+      "DOM"
     ],
-    // TypeScript 7 は node_modules/@types を自動では読み込まない。Node の
-    // グローバル（console / process / CryptoKey など）を使うので明示する。
-    "types": ["node"],
+    // Node の型は読まない（TypeScript 7 は node_modules/@types を自動では読み込まない）。
+    // core のソースは生成するコードに写され、利用者の tsconfig で型検査される。
+    // Node の型を入れていない利用者（Cloudflare Workers など）でも通るように、
+    // Node の API（node:crypto、Buffer、process など）を使うと、ここで型エラーになるようにする。
+    "types": [],
```

足す型の候補は、DOM と WebWorker でした。
WebWorker には `EcKeyAlgorithm` と `RsaHashedKeyAlgorithm` が無く、core の型検査が通りませんでした。

手順書は、足した型で Web 標準でない API を使えてしまわないかを確かめる、としていました。
DOM で増えるのは Web 標準の API の型だけで、`document` や `window` のように、ブラウザにしか無い API の型も入ります。
core のテストは、Web 標準の API だけを持つ edge-runtime の環境で走るので、core がブラウザにしか無い API を使うと、そのテストが `ReferenceError` で落ちます。
Node の型を外した後も core の型検査は通ったので、core のテスト以外のファイルが使うのは、Web 標準の API だけです（`crypto`、`fetch`、`URL`、`TextEncoder`、`atob` など）。

Node の型を外したのは、Node の API を使ったときに、core の型検査で落ちるようにするためです。
Node の型を残すと、core が `Buffer` や `process` を使っても core の型検査は通り、写した core を Cloudflare Workers のサンプルで型検査するまで気づけません。

### experimental の型検査にも DOM の型を足す

experimental は、PR 2 までの間、npm の core を import します。
core の型宣言が `JsonWebKey` などのグローバルの型を使うようになるので、DOM の型が無い experimental では、それらの型が解決されません。
解決されない型は何でも受け付けるので、`extractAlgorithmParamsFromJwk()` や `importJwkForJwsVerification()` に数値を渡しても、型検査が通ってしまいます（試して確かめました）。
experimental の tsconfig の `lib` にも DOM を足し、これまでどおり型検査されるようにします。

```diff lang="jsonc" title="packages/experimental/tsconfig.json"
+    // DOM は、core の型宣言が使う Web Crypto の型（JsonWebKey、RsaHashedImportParams など）を持つ。
+    // 無いと、それらの型を引数に取る core の関数に何を渡しても、型検査が通ってしまう。
     "lib": [
-      "ES2022"
+      "ES2022",
+      "DOM"
     ],
```

experimental は `node:crypto` を使うファイル（`id-jag/redeem-id-jag.ts`）を持つので、Node の型は残します。
google-login が core から使うのは、文字列を返す `generateRandomString()` だけなので、google-login の tsconfig は変えません。

### core の import を lint で検査する

写した core が生成物の中だけで閉じるように、core のテスト以外のファイルが、core の写されるファイルだけを相対パスで import することを検査します。
`.github/scripts/lint-core-imports.mjs` を足し、`pnpm run lint` で実行します。

```js title=".github/scripts/lint-core-imports.mjs（抜粋）"
export function coreTargetOf(path, specifier, copied) {
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  if (!target.startsWith(`${CORE_ROOT}/`)) return undefined;
  const candidates = [target.replace(/\.js$/, '.ts'), target.replace(/\.js$/, '.tsx'), target.replace(/\.mjs$/, '.mts'), target];
  return candidates.find((candidate) => copied.has(candidate));
}
```

検査するのは次の 2 つです。

- `core-import-outside`：import の行き先が、`packages/core/src` の、テストでないファイルであること。import の宣言、re-export、`import x = require()`、`import()`、`require()`、型の `import('…')` のどれも見ます。パッケージや Node のモジュール（`node:crypto`）は、利用者のプロジェクトに入れて型を付ける必要があり、テストのファイルは写されないためです。
- `core-reference`：`/// <reference ...>` を持たないこと。名指す型やファイルが、利用者のプロジェクトに無いためです。

この lint は、変える前の core で、2 つのファイルの `node:crypto` の import を `core-import-outside` として挙げ、変えた後の core では何も挙げませんでした。
lint のテスト（`lint-core-imports.test.mjs`）は `pnpm run test:supply-chain` で走ります。

採らなかった形は次のとおりです。

- **`lint-import-boundaries.mjs` に足す**：この lint は、CLI が写す apps のツリーの、base、機能、db の境界を検査します。core の import は境界の種類が違い、検査するファイルも違うので、別の lint にしました。
- **正規表現で import を探す**：複数行の import や、`import()`、型の `import('…')` を見落とします。ほかの lint（`lint-provider-layers.mjs` など）と同じく、TypeScript の構文木で探します。

### 地図の変更メモを書く

地図は、引数と戻り値の型や、処理の中の型の表明（`as`）を変えた関数も、変えた関数として数えます。
地図の検査（`pnpm run test:map-job`）は、型を替えた関数のうちエンドポイントに届く 6 個（`sign`、`verify`、`getJwaAlgorithm`、`extractAlgorithmParamsFromJwk`、`resolveJwkSigningAlg`、`importJwkForJwsVerification`）に、変更メモとテストを変えない理由を求めました。
型を替えた 10 個の関数を一つの節にまとめて書きます。

```md title="apps/map/changes/core-source-types.md（抜粋）"
## sign, verify, getJwaAlgorithm, extractAlgorithmParams, extractAlgorithmParamsFromJwk, resolveJwkSigningAlg, importJwkForJwsVerification, importKeyFromJwk, importPrivateKeyFromJwk, importPublicKeyFromJwk

引数、戻り値、変数の型と、型の表明（`as`）だけを、`webcrypto.<型>` から同じ名前のグローバルの型に替えた。
型は JavaScript に残らないので、受け付ける値と返す値は変わらない。
`tsc` が出力する core の JavaScript は、変える前とバイト単位で同じである。

テストを変えない理由: 型だけを変え、出力する JavaScript が変わらないので、振る舞いは変わらない。今のテストが同じ期待で通る。
```

## 検討事項

ケースはありません。
この方針は、型の書き方と検査だけを変え、OP の振る舞いを変えないためです。

## 合意

人の確認はまだです。

## 経緯

- PR #327 で、型を替え、core と experimental の tsconfig を直し、lint を足し、地図の変更メモを書きました。
- PR #329 で、core を `packages/core/src` から `apps/hono/src/oidc-provider/core/` へ移し、`packages/core/tsconfig.json` の設定を `apps/hono/tsconfig.core.json` に移しました。このページのコードと、`core-import-outside` の説明にある `packages/core/src` は、PR #327 のときのものです。lint は、移した後の core を検査します。
