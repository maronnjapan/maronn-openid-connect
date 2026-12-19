---
title: "CLI が core を生成し、core のパッケージを消す"
description: core のソースを apps/hono/src/oidc-provider/core に移して packages/core を消し、maronn-oidc generate が core を生成物の core/ に置く。apps は core を相対パスで読み、core は npm への公開をやめる。
status: implemented
focus: [ source, workspace, npmCore, templates, generate, output ]
prs: [ 329 ]
agreed: { on: 2026-12-19, how: individual, where: chat, timing: before }
---

## このページを読む目的

[対応のページ](../) の PR 3 で、core をパッケージにせずに apps/hono へ置いた方法と、CLI が core を生成物に含めた方法を、コードで確かめるページです。
[前の方針](../experimental-without-core/) で、npm で公開するパッケージは core を使わなくなりました。
この方針で、core のソースを `apps/hono/src/oidc-provider/core/` に移して `packages/core` を消し、生成したコードが npm の core の代わりに、生成物の中の core を使うようにしました。
読んだ後は、[生成コードを更新する手段を足す](../update-generated-code/) へ進んでください。

## 判断してほしいこと

- core を `apps/hono/src/oidc-provider/core/` に置き、apps/nextjs は `_oidc-provider/core/index.ts` の re-export を通して読む形で、初めて読む人が、core の置き場所と生成物の `core/` との関係を辿れるか。
- core のファイルどうしの import を拡張子なしで書き、Hono、Express、Fastify の生成物では CLI が `.js` を付ける形でよいか。
- core のテストの型検査を、`packages/core` にあったときと同じく、しないままにしてよいか。
- 以前の CLI で生成した OP が、npm にある core 0.14.1 のままで動き続け、core の新しい版は出ない、という扱いでよいか。
- `maronn-oidc explain` が core の関数を `core client-auth.ts:368` のように示す形を、変えずに残してよいか。生成物の直下にも同じ名前の `client-auth.ts` があるので、ドキュメントに「`core/` の下を開く」と書きました。
- experimental と google-login の README と JSDoc から core のパッケージの名前を消したので、2 つのパッケージを patch で上げる changeset を書きました。コードを変えずに 2 つを publish する形でよいか。

## いま見ているところ

図の「core のソース」「apps/hono と packages/live-op」「npm の @maronn-openid-connect/core」「CLI のビルド」「maronn-oidc generate」「生成したコード」です。
これまでの core は `packages/core` のパッケージで、apps は `@maronn-openid-connect/core` の名前で import していました。
CLI は、apps のファイルを写すときにその import を残し、利用者は npm から core を入れていました。
この方針の後は、core はパッケージではなく、apps/hono の `oidc-provider/` の一部になります。
CLI は、apps/hono のほかのファイルと一緒に core を写し、生成したコードは npm の core を使いません。

## 実装

### core を apps/hono に移し、packages/core を消す

`packages/core/src` のファイルを、テストも含めて `apps/hono/src/oidc-provider/core/` へ移し、`packages/core` を消しました。
apps/hono のファイルは、core を相対パスで import します。

```ts title="apps/hono/src/oidc-provider/app.ts（抜粋）"
  type ClientResolver,
  type ConsentResolver,
  type JwkSet,
  type SigningKey,
  type SigningKeyProvider,
  type TokenClientResolver,
} from './core/index.js';
```

生成物の `oidc-provider/` も同じ形なので、apps/hono のファイルは、生成物でも同じ行き先を指します。
`packages/live-op` は apps/hono のアプリを読むので、core もそこから読みます。

core のファイルどうしの import は、拡張子を付けずに書きました。
apps/nextjs をビルドする Turbopack は、`./x.js` を `x.ts` に解決しないためです。
型の `import()` だけは、`.js` を付けたまま残しました。

```ts title="apps/hono/src/oidc-provider/core/token-request.ts（抜粋）"
  claims?: import('./userinfo.js').ClaimsParameter;
```

CLI は、Hono、Express、Fastify の生成物の import に、ほかのファイルと同じく `.js` を付けます。
型の `import()` は書き換えないので、`.js` を残すと、生成物の `core/` は `packages/core/src` を写していたときと同じ内容になります。
`.github/scripts/lint-core-imports.mjs` の規則 `core-import-extension` と `core-import-type-extension` が、この 2 つの書き方を検査します。

採らなかった形は次のとおりです。

- `packages/core` を private な生成元として残す：PR 3 の最初の形です。人が、初めて読む人は core が private で、ビルドのときに差し替えていると気づかない、と返しました（「合意」）。
- apps/nextjs にも core の写しを置く：同じ core が 2 つになり、片方だけを直すことが起こります。

### apps/nextjs は apps/hono の core を re-export する

apps/nextjs には、`src/app/_oidc-provider/core/index.ts` の 1 ファイルだけを置きました。

```ts title="apps/nextjs/src/app/_oidc-provider/core/index.ts"
/**
 * core: the processing the specifications decide (parsing and validating the
 * requests, issuing and verifying the tokens, the keys, discovery), which the
 * endpoints of this app import from here.
 *
 * This app holds no copy of core. Its files sit in the Hono app, at
 * apps/hono/src/oidc-provider/core/, and this file re-exports them, so both
 * apps run the same code. `maronn-oidc generate` writes those files here, in
 * place of this file: the generated code has core in _oidc-provider/core/.
 *
 * The files of core import one another without extensions: Turbopack, which
 * builds this app, does not resolve `./x.js` to `x.ts`.
 */
export * from '../../../../../hono/src/oidc-provider/core';
```

apps/nextjs のファイルは、Next.js の生成物と同じく、拡張子を付けずに `'./core'` のように import します。

```ts title="apps/nextjs/src/app/_oidc-provider/resolvers.ts（抜粋）"
  SessionInfo,
  UserClaims,
  UserClaimsResolver,
} from './core';
```

`lint-core-imports.mjs` の規則 `core-reexport` が、このディレクトリにほかのファイルが無いことと、re-export の行き先が apps/hono の core であることを検査します。
apps/nextjs の `next build` は、re-export を通して apps/hono の core を解決できました。

### core の型検査とテスト

core のソースは、`apps/hono/tsconfig.core.json` で型検査します。
[PR 1 の方針](../core-source-types/) で `packages/core/tsconfig.json` に入れた設定と同じく、Node の型を読まず、DOM の型を読みます。

```jsonc title="apps/hono/tsconfig.core.json（抜粋）"
    "lib": [
      "ES2022",
      "DOM"
    ],
    // Node の型は読まない（TypeScript 7 は node_modules/@types を自動では読み込まない）。
    // core のソースは生成するコードに写され、利用者の tsconfig で型検査される。
    // Node の型を入れていない利用者（Cloudflare Workers など）でも通るように、
    // Node の API（node:crypto、Buffer、process など）を使うと、ここで型エラーになるようにする。
    "types": [],
```

apps/hono の `tsconfig.json` は Node の型を読み、`noUncheckedIndexedAccess` を切っているので、それとは別に検査します。
core のテストは、型検査から除きました。

```jsonc title="apps/hono/tsconfig.json（抜粋）"
  // core のソースは tsconfig.core.json でも検査する。core のテストは型検査に含めない。
  // packages/core に置いていたときから型検査しておらず、型の合わない値を渡すテストが残っている。
  "exclude": ["node_modules", "dist", "src/oidc-provider/core/**/*.test.ts"]
```

core のテストは、apps/hono の Vitest の project `core` として、`packages/core` のときと同じ Edge Runtime で走ります。

```ts title="apps/hono/vitest.config.ts（抜粋）"
        // core runs in the generated code of every runtime, Cloudflare Workers
        // and Vercel Edge included. Its tests run in the Edge Runtime, and
        // tsconfig.core.json type-checks its sources without the Node.js types.
        extends: true,
        test: {
          name: 'core',
          include: ['src/oidc-provider/core/**/*.test.ts'],
          environment: 'edge-runtime',
        },
```

### extract.json で、core を Hono のソースの一部にする

`packages/cli/extract.json` の `libraries.core` は、`package` を持たず、`directory` で apps/hono の core を指します。
関数カタログと地図は、ここから core の根を読みます。

```json title="packages/cli/extract.json（libraries の中）"
    "core": {
      "directory": "../../apps/hono/src/oidc-provider/core",
      "exclude": [
        "\\.test\\.tsx?$",
        "(^|/)test-helpers\\.ts$"
      ]
    },
```

Hono、Express、Fastify は、ソース `hono` の `oidc-provider/` を写すので、core はほかのファイルと一緒に生成物の `core/` に入ります。
Next.js は、`frameworks.nextjs.libraries` に、`_oidc-provider/core` へ core を置くと書きました。

```json title="packages/cli/extract.json（frameworks の中）"
    "nextjs": {
      "source": "nextjs",
      "root": "app",
      "layout": "nextjs",
      "files": {},
      "libraries": {
        "core": "_oidc-provider/core"
      }
    }
```

### Next.js の生成物では、re-export の代わりに core のファイルを置く

`extractProvider()` は、apps/nextjs のソースを読んだ後で、`withLibraries()` に通します。
`withLibraries()` は、`_oidc-provider/core/` の下のファイル（re-export の `index.ts`）を除き、apps/hono の core のファイルを置きます。

```ts title="packages/cli/src/generate.ts"
function withLibraries(
  framework: FrameworkDefinition,
  sourceFiles: ReadonlyMap<string, string>,
  definition: ExtractionDefinition,
  libraryFiles: ReadonlyMap<string, ReadonlyMap<string, string>> | undefined,
): ReadonlyMap<string, string> {
  const libraries = Object.entries(framework.libraries ?? {});
  if (libraries.length === 0) return sourceFiles;
  const files = new Map(sourceFiles);
  for (const [name, directory] of libraries) {
    const prefix = `${framework.root}/${directory}/`;
    for (const path of [...files.keys()]) if (path.startsWith(prefix)) files.delete(path);
    for (const [path, content] of libraryFiles?.get(name) ?? readSourceLibraryFiles(name, definition)) {
      files.set(`${prefix}${path}`, content);
    }
  }
  return files;
}
```

core のファイルは、`readSourceLibraryFiles()` が Hono のソースと同じ読み方で読みます。
リポジトリの中では apps/hono から、公開した CLI では `templates/hono/` から読み、`exclude` に合うテストは除きます。

```ts title="packages/cli/src/extract/templates.ts"
export function readSourceLibraryFiles(
  name: string,
  definition: ExtractionDefinition,
  packageRoot = PACKAGE_ROOT,
): Map<string, string> {
  const { source, path } = sourceOfLibrary(name, definition);
  const exclude = (definition.libraries?.[name]?.exclude ?? []).map((pattern) => new RegExp(pattern));
  const files = new Map<string, string>();
  for (const [file, content] of readSourceFiles(source, definition, packageRoot)) {
    if (!file.startsWith(`${path}/`)) continue;
    const within = file.slice(path.length + 1);
    if (exclude.some((pattern) => pattern.test(within))) continue;
    files.set(within, content);
  }
  return files;
}
```

置いた後の core のファイルは、apps のファイルと同じ処理を通ります。
import の書き方は、`outputSpecifier()` が配置に合わせます。
Hono、Express、Fastify では `.js` を付け、Next.js では拡張子を付けず、ディレクトリの `index.ts` はディレクトリ名で指します。

```ts title="packages/cli/src/generate.ts"
function outputSpecifier(fromOutput: string, toOutput: string, specifier: string, layout: Layout): string {
  if (layout === 'nextjs') {
    const directory = /\/index\.tsx?$/.test(toOutput) && !/\/index(\.[jt]sx?)?$/.test(specifier);
    return relativeSpecifier(fromOutput, toOutput, { extensionless: true, directory });
  }
  return relativeSpecifier(fromOutput, toOutput);
}
```

生成物の `resolvers.ts` は、Hono では `'./core/index.js'` を、Next.js では `'./core'` を import します。
`@maronn-openid-connect/core` をパッケージ名のまま書き出していた処理と、その名前を替える `corePackageName` のオプション（`packages/cli/src/generator.ts`）は、apps が core を相対パスで import するようになったので消しました。
CLI の公開 API は `run` だけなので、利用者には影響しません。

生成物の直下には、core と同じ名前の `client-auth.ts` と `client-jwks-uri.ts` があるので、core は `core/` の下に置いたままです。

### 公開する CLI に core のソースを持たせる

公開する CLI には `apps/` が無いので、`pnpm run build` の `collect.ts` が、ソースを `templates/<ソース>/` に写します。
core は Hono のソースの一部なので、`templates/hono/oidc-provider/core/` に入ります。
テストは写さず、core は 36 ファイルになりました。

```ts title="packages/cli/src/extract/collect.ts（先頭のコメント）"
 * `pnpm run build` (after tsc): copy the sources of extract.json into
 * templates/<source>/ and bake the catalog of each root into
 * templates/<source>/<root>.catalog.json, so the published package can
 * generate without apps/ (core comes with the Hono source, in
 * templates/hono/oidc-provider/core/). The function catalog of every library
 * and source (functions.ts) is baked into templates/functions.catalog.json, so
 * `explain` works without the sources of the packages.
```

apps のファイルと同じ読み方なので、リポジトリの中では、core を変えたときも、CLI をビルドし直さずに生成物へ入ります。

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

```diff lang="js" title="packages/cli/scripts/test-matrix.mjs"
+// The packages the generated code installs from npm. core is not one of them.
 const workspacePaths = {
-  '@maronn-openid-connect/core': [dist('core/dist/index.d.ts')],
   '@maronn-openid-connect/experimental/*': [dist('experimental/dist/*/index.d.ts')],
```

`packages/cli/src/__tests__/cli.test.ts` は、4 つのフレームワークで次のことを確かめます。

- 生成物の `core/`（Next.js は `_oidc-provider/core/`）に、core のテスト以外のファイルがすべて入る。
- 生成物のどのファイルも、`@maronn-openid-connect/core` を import しない。
- `resolvers.ts` が、Hono では `'./core/index.js'` を、Next.js では `'./core'` を import する。
- 生成物の core のコードは apps/hono の core と同じで、違いは Next.js 以外で import に付く `.js` だけである。

```ts title="packages/cli/src/__tests__/cli.test.ts"
    it('should keep the code of core as apps/hono has it, and only give its imports the .js extension outside Next.js', () => {
      const hono = coreOf(generatedInto('hono'), 'hono');
      const nextjs = coreOf(generatedInto('nextjs'), 'nextjs');
      const differing = coreFiles.filter((name) => {
        const source = readFileSync(join(coreSource, name), 'utf8');
        return (
          readFileSync(join(hono, name), 'utf8') !== source.replace(/from '(\.[^']*)'/g, "from '$1.js'") ||
          readFileSync(join(nextjs, name), 'utf8') !== source
        );
      });
      expect(differing).toEqual([]);
    });
```

`packages/cli/src/__tests__/framework-libraries.test.ts` は、例のライブラリで、re-export のファイルの代わりにライブラリのファイルを置くこと、ソースがそのディレクトリに持つファイルを残さないこと、ライブラリの中の import を配置の書き方にすることを確かめます。
`extract.json` の core が Hono のソースの `oidc-provider/core` にあり、テストを除いて読めることと、どのソースにも無いライブラリを拒むことも確かめます。
4 つの samples を生成し直しても、生成物に差分は出ませんでした。

### npm への公開をやめ、core に依存するパッケージを置かない

`.github/scripts/verify-release-contract.mjs` に、`@maronn-openid-connect/core` という名前のパッケージが無いことの検査を足しました。

```js title=".github/scripts/verify-release-contract.mjs"
export function assertNoCorePackage(manifests) {
  if (!manifests.some((manifest) => manifest.name === CORE)) return;

  throw new Error(
    `${CORE} という名前のパッケージを置いてはいけません。` +
      'core のソースは apps/hono/src/oidc-provider/core にあり、CLI が生成するコードに写します' +
      '（RELEASE.md「core は npm へ出さない」）。',
  );
}
```

`packages/*`、`apps/*`、`samples/*` のどのパッケージも、core を `dependencies`、`devDependencies`、`peerDependencies`、`optionalDependencies` に書かないことも検査します。
core はパッケージではないので、core に依存すると、npm に残る古い core が入るためです。

```js title=".github/scripts/verify-release-contract.mjs"
export function assertNoPackageDependsOnCore(manifests) {
  const dependents = manifests
    .map((manifest) => ({
      name: packageLabel(manifest),
      fields: DEPENDENCY_FIELDS.filter((field) => manifest[field]?.[CORE] !== undefined),
    }))
    .filter(({ fields }) => fields.length > 0);
  if (dependents.length === 0) return;
```

core を変えると生成するコードが変わるので、`.github/scripts/verify-changeset-coverage.mjs` が、`package` を持たないライブラリのディレクトリを cli の持ち物にします。
core を変えた PR には、cli の changeset が要ります。

```js title=".github/scripts/verify-changeset-coverage.mjs（抜粋）"
    ...Object.values(extract?.libraries ?? {})
      .filter((library) => library.package === undefined)
      .map((library) => ({ name, directory: toPath(directory, library.directory) })),
```

`RELEASE.md` の「core は npm へ出さない」の節に、core がパッケージでないことと、この 2 つの検査を書きました。
`.github/workflows/release.yml` のコメントの publish 対象から core を消しました。

### 地図とテストの画面が、移した core を変えたと数えないようにする

core の根の名前 `core` と、関数の id（`core:client-auth.ts#verifyClientSecret` など）は変えていません。
地図の解析は、PR の変更を、fork point の側と作業ツリーの側の根で読み比べます。
core の場所が変わったので、fork point の側は、fork point の `extract.json` の根で読むようにしました。

```ts title="packages/map-analysis/src/changes.ts"
export function rootsAt(repository: string, revision: string, current: readonly AnalysisRoot[], definition: ExtractionDefinition): readonly AnalysisRoot[] {
  const files = revisionFiles(repository, revision);
  if (!files.exists(EXTRACTION_PATH)) return current;
  const before = JSON.parse(files.read(EXTRACTION_PATH)) as ExtractionDefinition;
  const same = (a: ExtractionDefinition, b: ExtractionDefinition) => JSON.stringify([a.sources, a.libraries ?? {}]) === JSON.stringify([b.sources, b.libraries ?? {}]);
  return same(before, definition) ? current : readRoots(repository, before, posix.dirname(EXTRACTION_PATH), files);
}
```

git の rename の対応は、根のパスとそれ以外に分けて求めます。
samples に同じ内容の core の写しがあり、まとめて求めると、根の外の写しが rename の相手に選ばれるためです。

```ts title="packages/map-analysis/src/changes.ts（collectChanges の中）"
  // git diffs the files of the roots apart from the others, so it pairs a rename of the roots within them.
  const paths = [...new Set([...rootPaths(repo.roots), ...rootPaths(baseRoots)])].sort();
  const others = ['.', ...paths.map((path) => `:(exclude)${path}`)];
```

変更の履歴（`packages/map-analysis/src/history.ts`）も、履歴の中の `extract.json` から、移す前の根の場所を読みます（`historyRoots()`）。
`pnpm run test:map-job` で地図をビルドすると、変わった関数の一覧は空で、移した core の関数は、足した関数にも変えた関数にも数えられませんでした。

テストの画面の差分（`packages/test-catalog/src/build.ts` の `readBaseCatalog()`）も、fork point の側のテストのファイルを、fork point の根で選びます。
地図の解析が求めた fork point の根は、`ChangeResult.baseRoots` で渡します。
作業ツリーの根で選んでいたときは、移す前の core のテストのファイル（`packages/core/src/*.test.ts`）がどの根にも入らず、移した core のテスト 1,663 件が、足したテストに数えられていました。
名前を変えたファイルのテストは、移した先のパスで、作業ツリーの同じテストと対にします（`pairBaseIds()`）。

```ts title="packages/test-catalog/src/build.ts"
export function changedTestFiles(changes: Pick<ChangeResult, 'files' | 'baseRoots'>, roots: readonly AnalysisRoot[], baseFiles: ReadonlySet<string>): { changed: Set<string>; base: TestFile[]; renamedTo: Map<string, string> } {
  const changed = new Set<string>();
  const before = new Set<string>();
  const renamedTo = new Map<string, string>();
  for (const file of changes.files) {
    if (file.after !== undefined && testFileOf(roots, file.after) !== undefined) changed.add(file.after);
    if (file.before === undefined || testFileOf(changes.baseRoots, file.before) === undefined) continue;
    changed.add(file.before);
    if (baseFiles.has(file.before)) before.add(file.before);
    if (file.after !== undefined && file.after !== file.before) renamedTo.set(file.before, file.after);
  }
  return { changed, base: testFiles(changes.baseRoots, [...before]), renamedTo };
}
```

地図をビルドし直すと、テストの数は 9,488 から 9,538 になり、単体のテストの数（6,486）は変わりませんでした。
足したテストは 54 件で、どれもこの PR で書いたテストです。

テストの到達を計る `packages/test-reach` と、`.github/scripts/lint-function-docs.mjs`、`codecov.yml` の関数カタログのディレクトリからは `packages/core/src` を消しました。
core は `apps/hono/src/oidc-provider` の中にあるためです。
`scripts/audit-wiring.mjs` は、パッケージの無いライブラリの `package.json` を読まず、地図の解析と同じく、ライブラリの根を先に照らします。

### samples と Conformance を直す

4 つの samples の `package.json` から core の依存と、`build`、`launch`、`test` の core の `--filter` を消し、`pnpm --filter "./samples/*" run generate` で生成し直しました。
samples が手で書いた `src/app.ts`（hono-cloudflare、express-flyio、fastify-flyio）と `src/signing-keys.ts`（nextjs-vercel）は、core の import を生成物の `core/` に向けました。
デプロイのスクリプト、Dockerfile のコメント、nextjs-vercel の README の core の説明も直しました。
`tests/conformance/fapi2/` は、生成した OP が `core/` を持つので、試験用コンテナへの core のマウントと core のビルドを消しました。

### ドキュメントを直す

README と `AGENTS.md` の「置き場所」に、core が `apps/hono/src/oidc-provider/core` にあることを書きました。
`packages/cli/README.md`、`RELEASE.md`、`docs/fapi2-ledger.md`、`docs/library-document` のページから、core を npm から入れる説明と、`packages/core` の場所を消しました。
`docs/library-document` の `guides/core.md` は、生成物の `core/` の置き場所、import の仕方、変えるときの注意、以前の CLI で生成したコードからの移り方を書いたページにしました。
消した `packages/core/README.md` の「関数を組み合わせる」の節は、`guides/core.md` に移しました。
experimental と google-login の README も、インストールのコマンドから core を消し、JSDoc から core のパッケージの名前を消しました。
台帳の記録が名指す core のファイルの場所も、`apps/hono/src/oidc-provider/core` に書き換えました。

### explain と関数カタログは変えない

`maronn-oidc explain fn verifyClientSecret` は、関数を `core client-auth.ts:368` と示します。
生成物の `core/client-auth.ts` の同じ行です。
生成物の core は apps/hono の core と import の `.js` だけが違うので、行は変わりません。
カードの所在を `core/client-auth.ts` に変える形は採りませんでした。
カタログは地図（`apps/map`）とテストの画面も読むので、変えると直す範囲が広がるためです。

PR 2 から、core と experimental の `internal/` に同じ名前の関数が 39 あり、`explain fn generateRandomString` は `fn core:generateRandomString` のように root を付けるよう求めます。
Hono と Next.js に同じ名前の関数があるときと同じ振る舞いなので、変えていません。

## 検討事項

ケースはありません。
生成物の core は、npm の core と同じ処理をするので、OP の振る舞いは変わらないためです。

## 合意

- 2026-12-19：気になる点が返された。PR #329 で、core を private なパッケージとして残し、生成するときに差し替える形は、見て分かりにくい。初めて読む人は、core が private で、ビルドのときに差し替えていると気づかない。experimental と google-login から core を引きはがしたので、core をライブラリとして残さない方がよい気がしてきた。そのあたりを含めて考え直してほしい。
- 2026-12-19：会話で個別に合意した。core を apps/hono の中に移す方針で作ってよいと言った。方針は、core を apps/hono/src/oidc-provider/core/ に移して packages/core を消す、core の中の import を拡張子なしにする、apps/nextjs には apps/hono の core を再 export するファイルを 1 つだけ置く、CLI は Next.js のコードを生成するときにそのファイルの代わりに core のファイルを書く、というもの。

## 経緯

- PR #327 で、この方針を計画として書きました。
- PR #329 で、最初は `packages/core` を private な生成元として残し、CLI が core のソースを `templates/core/` に写して、生成したコードの core の import を相対パスに書き換える形で実装しました。
- 同じ PR #329 で、人が返した気になる点（「合意」の 1 つ目）を受けて、core を `apps/hono/src/oidc-provider/core` へ移し、`packages/core` を消す形に作り直しました。このページの「実装」は、作り直した形です。
- 作り直した形の地図のコメントで、テストの差分が、移した core のテストを足したテストに数えていると分かりました。同じ PR #329 で、テストの画面の差分も fork point の根で読むように直しました（「地図とテストの画面が、移した core を変えたと数えないようにする」の節）。
