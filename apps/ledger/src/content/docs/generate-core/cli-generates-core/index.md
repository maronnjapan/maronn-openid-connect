---
title: "CLI が core を生成し、core を private にする"
description: maronn-oidc generate が core のソースを生成物の core/ に写し、@maronn-openid-connect/core の import を相対パスに書き換える。core は private にして、npm への公開をやめる。
status: discussing
focus: [ npmCore, templates, generate, output ]
prs: [ 329 ]
---

## このページを読む目的

[対応のページ](../) の PR 3 で、CLI が core を生成物に含めた方法と、core の公開をやめた方法を、コードで確かめるページです。
[前の方針](../experimental-without-core/) で、npm で公開するパッケージは core を使わなくなりました。
この方針で、生成したコードが npm の core の代わりに、生成物の中の core を使うようにしました。
読んだ後は、[生成コードを更新する手段を足す](../update-generated-code/) へ進んでください。

## 判断してほしいこと

- core を生成物の `core/`（Next.js は `_oidc-provider/core/`）に置き、生成したコードが相対パスで import する形でよいか。
- 以前の CLI で生成した OP が、npm にある core 0.14.1 のままで動き続け、core の新しい版は出ない、という扱いでよいか。
- `maronn-oidc explain` が core の関数を `core client-auth.ts:368` のように示す形を、変えずに残してよいか。生成物の直下にも同じ名前の `client-auth.ts` があるので、ドキュメントに「`core/` の下を開く」と書きました。
- experimental と google-login の README から core を入れる手順を消したので、2 つのパッケージを patch で上げる changeset を書きました。README の直しだけで 2 つを publish する形でよいか。

## いま見ているところ

図の「npm の @maronn-openid-connect/core」「CLI のビルド」「maronn-oidc generate」「生成したコード」です。
これまでの CLI は、apps のファイルを写すときに、`@maronn-openid-connect/core` の import をそのまま残し、利用者は npm から core を入れていました。
この方針の後は、CLI が core のソースも写し、生成したコードは npm の core を使いません。

## 実装

### 写すライブラリを extract.json に書く

core を生成物に写すことと、置き先のディレクトリを、`packages/cli/extract.json` の `libraries.core` の `output` に書きました。
`output` の無い experimental と google-login は、これまでどおり関数カタログが読むだけで、写しません。

```json title="packages/cli/extract.json"
    "core": {
      "package": "@maronn-openid-connect/core",
      "directory": "../core/src",
      "exclude": [
        "\\.test\\.tsx?$",
        "(^|/)test-helpers\\.ts$"
      ],
      "output": "core"
    },
```

### 公開する CLI に core のソースを持たせる

公開する CLI には `packages/core` が無いので、`pnpm run build` の `collect.ts` が、`output` を持つライブラリのソースを `templates/<名前>/` に写します。
テストと `test-helpers.ts` は、`exclude` で除きます。
core は 36 ファイルになりました。

```ts title="packages/cli/src/extract/collect.ts"
  for (const [name, library] of Object.entries(definition.libraries ?? {})) {
    if (library.output === undefined) continue;
    if (definition.sources[name] !== undefined) {
      throw new Error(`extract.json names both a source and a library "${name}": their templates would share templates/${name}/`);
    }
    const files = readLibraryFiles(name, definition, packageRoot);
    if (files === undefined) {
      throw new Error(`The sources of the library "${name}" are missing: the templates are copied from the repository`);
    }
    for (const [path, content] of files) {
      const target = join(templatesRoot, name, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
      written.push(`${name}/${path}`);
    }
  }
```

`generate` は、リポジトリの中では `packages/core/src` を直接読み、公開した CLI では `templates/core/` を読みます（`packages/cli/src/extract/templates.ts` の `readOutputLibraryFiles()`）。
apps のファイルと同じ読み方なので、core を変えたときも、CLI をビルドし直さずに生成物へ入ります。

### core の import を、生成物の core/ への相対パスに書き換える

`extractProvider()` が import の行き先を出力の配置に合わせる `mapSpecifiers()` の中で、`@maronn-openid-connect/core` を、出力の `core/index.ts` への相対パスに替えました。

```diff lang="ts" title="packages/cli/src/generate.ts"
     content = mapSpecifiers(content, (specifier) => {
-      if (specifier === CORE_PACKAGE) return options.corePackageName ?? CORE_PACKAGE;
+      // The package of a library the output holds is imported from its copy, through its index.ts.
+      const library = libraries.find((candidate) => candidate.specifier === specifier);
+      if (library !== undefined) {
+        return outputSpecifier(outputPath, posix.join(library.directory, 'index.ts'), specifier, framework.layout);
+      }
       const target = resolveRelative(sourcePath, specifier, known);
```

`outputSpecifier()` は、これまで apps のファイルの相対 import に使っていた書き方を、関数に切り出したものです。
Hono、Express、Fastify では `.js` を付け、Next.js では拡張子を付けず、ディレクトリの `index.ts` はディレクトリ名で指します。
生成物の `resolvers.ts` は、Hono では `'./core/index.js'`、Next.js では `'./core'` を import します。

core のファイルは、`libraryFilesForOutput()` が `core/` の下に書きます。
変えるのは相対 import の書き方だけで、Hono、Express、Fastify の `core/` は `packages/core/src` と同じ内容になります。
Next.js の `_oidc-provider/core/` は、import の `.js` だけが除かれます。

```ts title="packages/cli/src/generate.ts（libraryFilesForOutput の中）"
    const known = new Set(library.files.keys());
    for (const [path, source] of library.files) {
      const outputPath = posix.join(library.directory, path);
      const content = mapSpecifiers(source, (specifier) => {
        const target = resolveRelative(path, specifier, known);
        if (target === undefined) {
          if (specifier.startsWith('.')) {
            throw new Error(`${library.name}/${path} imports ${specifier}, which is not part of the library`);
          }
          return undefined;
        }
        return outputSpecifier(outputPath, posix.join(library.directory, target), specifier, layout);
      });
      files.push({ path: outputPath, content });
    }
```

生成物の直下には、core と同じ名前の `client-auth.ts` と `client-jwks-uri.ts` がすでにあるので、core は `core/` の下に置きました。
apps のファイルが `core/` の下に来る配置になったときは、生成を止めます（`sits in core/, where the output holds the library core`）。
`corePackageName` のオプション（`packages/cli/src/generator.ts`）は、core のパッケージ名を替えるためのものだったので、消しました。
CLI の公開 API は `run` だけなので、利用者には影響しません。

採らなかった形は次のとおりです。

- core を生成物の直下に置く：同じ名前の `client-auth.ts` と `client-jwks-uri.ts` がぶつかります。
- core の import を、パッケージ名のまま tsconfig の `paths` で写しに向ける：利用者の tsconfig とバンドラーの設定が要り、生成したコードだけでは動きません。

### インストールの案内から core を消す

`generate` の最後に表示するインストールのコマンドを、フレームワークのパッケージの一覧から組み立てる形にしました。
これまでは、core の後ろに機能のパッケージを差し込む文字列の置き換えでした。

```ts title="packages/cli/src/index.ts"
const INSTALL_PACKAGES: Record<string, { packages: readonly string[]; devPackages: readonly string[] }> = {
  hono: { packages: ['hono'], devPackages: [] },
  express: { packages: ['express', 'hono'], devPackages: ['@types/express'] },
  fastify: { packages: ['fastify', 'hono'], devPackages: [] },
  nextjs: { packages: [], devPackages: ['next', 'react', 'react-dom'] },
};
```

Hono は `pnpm add hono`、Next.js は `pnpm add -D next react react-dom` を表示します。
`--enable device-authorization-grant` のように npm のパッケージを使う機能を有効にすると、`pnpm add` にそのパッケージが足されます。
`--help` の dpop と mtls の説明の「with no package beside core」は、「with no package to install」に直しました。

### 生成物が npm の core を使わないことを確かめる

`packages/cli/scripts/test-matrix.mjs` の `paths` から core を消しました。
164 通りの生成物を型検査するときに core のパッケージを解決できないので、`@maronn-openid-connect/core` の import が生成物に残ると、型検査が落ちます。
1 つのファイルに import を戻して走らせ、TS2307 で落ちることを確かめました。

```diff lang="js" title="packages/cli/scripts/test-matrix.mjs"
+// The packages the generated code installs from npm. core is not one of them.
 const workspacePaths = {
-  '@maronn-openid-connect/core': [dist('core/dist/index.d.ts')],
   '@maronn-openid-connect/experimental/*': [dist('experimental/dist/*/index.d.ts')],
```

`packages/cli/src/__tests__/cli.test.ts` には、4 つのフレームワークで、生成物が `core/` を持ち、テストを写さず、`@maronn-openid-connect/core` を import しないことのテストを足しました。
`packages/cli/src/__tests__/output-libraries.test.ts` は、例のライブラリで、2 つの配置の import の書き方と、`index.ts` が無いとき、ライブラリの外を import するとき、apps のファイルとぶつかるときに生成が止まることを確かめます。

### core を private にする

`packages/core/package.json` に `private: true` を足し、`publishConfig` を消しました。
`build` と `exports` は残しました。
`apps/hono`、`apps/nextjs`、`packages/live-op` が、今のままパッケージ名で core を import するためです。

```diff lang="json" title="packages/core/package.json"
   "version": "0.14.1",
+  "private": true,
   "description": "OpenID Connect Provider core implementation",
```

`.github/scripts/verify-release-contract.mjs` に、core が private で `publishConfig` を持たないことと、npm へ出すパッケージが core を `dependencies`、`peerDependencies`、`optionalDependencies` に書かないことの検査を足しました。
npm へ出すパッケージが private の core に依存すると、Changesets の `changeset version` が止まるためです。

```js title=".github/scripts/verify-release-contract.mjs"
export function assertCoreIsPrivate(packageJson) {
  if (packageJson.private === true && packageJson.publishConfig === undefined) return;

  throw new Error(
    `${CORE} の package.json は private: true にし、publishConfig を書いてはいけません。` +
      'core は npm へ出さず、CLI が生成するコードに写します（RELEASE.md「core は npm へ出さない」）。',
  );
}
```

`packages/core/src` を変えると生成するコードが変わるので、`.github/scripts/verify-changeset-coverage.mjs` の `selectExtractedSources()` が、`output` を持つライブラリのディレクトリを cli の持ち物にします。
core を変えた PR には、cli の changeset が要ります。
`RELEASE.md` には「core は npm へ出さない」の節を足し、`.github/workflows/release.yml` のコメントの publish 対象から core を消しました。

### samples と Conformance を直す

4 つの samples の `package.json` から core の依存と、`build`、`launch`、`test` の core の `--filter` を消し、`pnpm --filter "./samples/*" run generate` で生成し直しました。
samples が手で書いた `src/app.ts`（hono-cloudflare、express-flyio、fastify-flyio）と `src/signing-keys.ts`（nextjs-vercel）は、core の import を生成物の `core/` に向けました。
デプロイのスクリプト、Dockerfile のコメント、nextjs-vercel の README の core の説明も直しました。
`tests/conformance/fapi2/` は、生成した OP が `core/` を持つので、試験用コンテナへの core のマウントと core のビルドを消しました。

### ドキュメントを直す

README、`AGENTS.md` の「置き場所」、`packages/core/README.md`、`packages/cli/README.md`、`docs/fapi2-ledger.md`、`docs/library-document` のページから、core を npm から入れる説明を消しました。
`docs/library-document` の `guides/core.md` は、生成物の `core/` の置き場所、import の仕方、変えるときの注意、以前の CLI で生成したコードからの移り方を書いたページにしました。
experimental と google-login の README も、インストールのコマンドから core を消しました。
experimental と google-login のソースのコメントにある「`@maronn-openid-connect/core` とは別 package」などは、誤りではないので変えていません。

### explain と関数カタログは変えない

`maronn-oidc explain fn verifyClientSecret` は、関数を `core client-auth.ts:368` と示します。
生成物の `core/client-auth.ts` の同じ行です。
Hono の配置では core のファイルが同じ内容で、Next.js の配置でも import の `.js` を除くだけなので、行は変わりません。
カードの所在を `core/client-auth.ts` に変える形は採りませんでした。
カタログは地図（`apps/map`）とテストの画面も読むので、変えると直す範囲が広がるためです。

PR 2 から、core と experimental の `internal/` に同じ名前の関数が 39 あり、`explain fn generateRandomString` は `fn core:generateRandomString` のように root を付けるよう求めます。
Hono と Next.js に同じ名前の関数があるときと同じ振る舞いなので、変えていません。

## 検討事項

ケースはありません。
写した core は npm の core と同じ処理をするので、OP の振る舞いは変わらないためです。

## 合意

- 2026-12-19：気になる点が返された。PR #329 で、core を private なパッケージとして残し、生成するときに差し替える形は、見て分かりにくい。初めて読む人は、core が private で、ビルドのときに差し替えていると気づかない。experimental と google-login から core を引きはがしたので、core をライブラリとして残さない方がよい気がしてきた。そのあたりを含めて考え直してほしい。

## 経緯

- PR #327 で、この方針を計画として書きました。
- PR #329 で、CLI が core のソースを生成物の `core/` に写し、core の import を相対パスに書き換え、core を private にして npm への公開をやめました。
