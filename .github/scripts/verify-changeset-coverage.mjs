/**
 * publish 可能なパッケージの出荷物を変更した PR が、その PR 自身で changeset を
 * 追加しているかを検証する。
 *
 * 【なぜ必要か】
 * リリースは Changesets の二段階フロー（`.github/workflows/release.yml`）で動く。
 * 未消化の changeset があるときだけ「Version Packages」PR が作られ、その PR を
 * マージすると publish される。裏を返すと **changeset を書き忘れた変更は
 * Version Packages PR に現れず、publish されないまま main に埋もれる**。
 * CI は緑、PR もマージ済みなので、書き忘れに気づく手がかりがどこにもない。
 *
 * そこでこのスクリプトが「出荷物が変わったなら changeset がある」ことを PR 時点で
 * 強制し、packages/cli にオプション追加や実装修正が入った時点で
 * publish 導線（Version Packages PR）が必ず立ち上がる状態を保証する。
 *
 * 【リリース不要の変更をどう通すか】
 * `pnpm changeset --empty` で空の changeset を追加する。空 changeset は
 * `changeset version` がバージョンを上げずに消化するため、「リリース不要と判断した」
 * ことを diff に残したままチェックを通せる。判断がレビューに載るのが狙いなので、
 * ラベルや環境変数によるスキップ手段はあえて用意しない。
 *
 * 【対象の切り出し方】
 * - パッケージ: `packages` 配下の各 `package.json` のうち private でないもの（= npm に出る）
 * - 抽出元: パッケージの `extract.json` が `sources` に挙げるディレクトリ（`include` の各要素）と、
 *   `libraries` のうち `package` を持たないもの（生成コードに写すライブラリ。core）のディレクトリ。
 *   packages/cli の生成コードは apps/hono と apps/nextjs のコードをビルド時にコピーしたもので、
 *   core（apps/hono/src/oidc-provider/core）もその中にあるので、抽出元の変更は packages/cli の出荷物の
 *   変更になる。core はパッケージではないので、core の変更は cli の changeset で出す
 * - 変更ファイル: 出荷物に入らないもの（テスト・CHANGELOG・vitest 設定）は除外する
 * - changeset: **この PR で追加された** `.changeset/*.md` だけを見る。
 *   main に溜まっている既存 changeset を数えると、前の PR の changeset が
 *   今回の変更の CHANGELOG 記載を肩代わりしてしまい、変更履歴が欠ける。
 *
 * 【変更ファイルの受け取り方】
 * base の SHA（環境変数 `BASE_SHA`）だけを受け取り、変更ファイルと追加された changeset は
 * このスクリプトが `git diff` から読む。一覧そのものを環境変数で受け取らないのは、Linux が
 * 1 つの環境変数に 128 KiB までしか許さず、変更ファイルが千数百を超える PR では git も node も
 * 起動できなくなるからである（`Argument list too long`）。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { parseChangesetBumps } from './verify-release-contract.mjs';

const PACKAGE_GLOB_ROOT = 'packages';

/** 出荷物（npm tarball）に入らず、publish を伴わない変更 */
const NON_SHIPPED_FILE_PATTERNS = [
  /(^|\/)__tests__\//,
  /\.test\.[cm]?[jt]sx?$/,
  /(^|\/)CHANGELOG\.md$/,
  /(^|\/)vitest\.config\.[cm]?[jt]s$/,
];

export function selectPublishablePackages(entries) {
  return entries
    .filter(({ manifest }) => manifest.name !== undefined && manifest.private !== true)
    .map(({ directory, manifest }) => ({ name: manifest.name, directory }));
}

/**
 * extract.json の sources が抽出するディレクトリと、libraries のうち `package` を持たないもの
 * （生成コードに写すライブラリ。core）のディレクトリを、それを抽出するパッケージの持ち物にする。
 * directory はパッケージからの相対パス、include はその下のディレクトリ名。
 * `package` を持つライブラリ（experimental、google-login）は、利用者が npm から入れ、関数カタログが
 * 読むだけで写さないので、持ち物にしない。
 */
export function selectExtractedSources(entries) {
  const toPath = (...parts) => normalize(join(...parts)).split('\\').join('/');
  return entries.flatMap(({ name, directory, extract }) => [
    ...Object.values(extract?.sources ?? {}).flatMap((source) =>
      (source.include ?? []).map((include) => ({ name, directory: toPath(directory, source.directory, include) })),
    ),
    ...Object.values(extract?.libraries ?? {})
      .filter((library) => library.package === undefined)
      .map((library) => ({ name, directory: toPath(directory, library.directory) })),
  ]);
}

export function isReleaseRelevantPath(path) {
  return !NON_SHIPPED_FILE_PATTERNS.some((pattern) => pattern.test(path));
}

export function findChangedPublishablePackages(changedFiles, packages) {
  const changed = new Set();

  for (const file of changedFiles) {
    if (!isReleaseRelevantPath(file)) continue;

    // `packages/cli-extra/...` が `packages/cli` に一致しないよう境界を `/` で判定する
    const owner = packages.find(({ directory }) => file.startsWith(`${directory}/`));
    if (owner) changed.add(owner.name);
  }

  return [...changed].sort();
}

export function assertChangesetCoversChangedPackages({ changedPackages, addedChangesets }) {
  if (changedPackages.length === 0) return;

  // 空 changeset =「リリース不要」と作者が明示した合図
  const hasEmptyChangeset = addedChangesets.some(({ bumps }) => Object.keys(bumps).length === 0);
  if (hasEmptyChangeset) return;

  const releasedPackages = new Set(addedChangesets.flatMap(({ bumps }) => Object.keys(bumps)));
  const missing = changedPackages.filter((name) => !releasedPackages.has(name));
  if (missing.length === 0) return;

  throw new Error(
    `次のパッケージの出荷物が変更されていますが、この PR に対応する changeset がありません: ${missing.join(', ')}\n` +
      'changeset が無い変更は Version Packages PR に現れず、publish されないまま main に埋もれます。\n' +
      '  - リリースする場合:   pnpm changeset を実行し、生成された .changeset/*.md をコミットしてください\n' +
      '  - リリース不要の場合: pnpm changeset --empty を実行し、生成された .changeset/*.md をコミットしてください',
  );
}

function readPublishablePackages(repositoryRoot) {
  const packagesRoot = join(repositoryRoot, PACKAGE_GLOB_ROOT);

  const entries = readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      directory: `${PACKAGE_GLOB_ROOT}/${entry.name}`,
      manifest: JSON.parse(readFileSync(join(packagesRoot, entry.name, 'package.json'), 'utf8')),
    }));

  const packages = selectPublishablePackages(entries);
  const extracted = selectExtractedSources(
    packages.map(({ name, directory }) => {
      const extractPath = join(repositoryRoot, directory, 'extract.json');
      return {
        name,
        directory,
        extract: existsSync(extractPath) ? JSON.parse(readFileSync(extractPath, 'utf8')) : undefined,
      };
    }),
  );
  return [...packages, ...extracted];
}

function readAddedChangesets(repositoryRoot, addedChangesetPaths) {
  return addedChangesetPaths.map((file) => ({
    file,
    bumps: parseChangesetBumps(readFileSync(join(repositoryRoot, file), 'utf8')),
  }));
}

/** リポジトリのルートで git を実行し、標準出力を返す。 */
function runGit(repositoryRoot, args) {
  return execFileSync('git', args, { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

/**
 * base から HEAD までに変わったパスを git から読む。
 *
 * `git diff --name-only -z --diff-filter=<filter> <base>...HEAD -- <pathspec>` を実行する。
 * `-z` はパスを NUL で区切り、空白や非 ASCII の文字を含むパスも引用符なしでそのまま返す。
 * base が空（PR でないラン）のときの `...HEAD` は HEAD 同士の比較で、変更なしになる。
 *
 * @param {object} input
 * @param {string} input.baseSha 比べる base のコミット。
 * @param {string} input.diffFilter `--diff-filter` の値（`d` は削除以外、`A` は追加だけ）。
 * @param {readonly string[]} [input.pathspec] 絞り込むパス。
 * @param {(args: string[]) => string} input.git git を実行して標準出力を返す関数。
 * @returns {string[]} 変わったパス（リポジトリのルートからの相対パス）。
 */
export function readDiffPaths({ baseSha, diffFilter, pathspec = [], git }) {
  const output = git(['diff', '--name-only', '-z', `--diff-filter=${diffFilter}`, `${baseSha}...HEAD`, '--', ...pathspec]);
  return output.split('\0').filter((path) => path.length > 0);
}

function verifyChangesetCoverage() {
  const repositoryRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
  const baseSha = process.env.BASE_SHA ?? '';
  const git = (args) => runGit(repositoryRoot, args);

  const packages = readPublishablePackages(repositoryRoot);
  const changedPackages = findChangedPublishablePackages(
    readDiffPaths({ baseSha, diffFilter: 'd', git }),
    packages,
  );

  const addedChangesets = readAddedChangesets(
    repositoryRoot,
    readDiffPaths({ baseSha, diffFilter: 'A', pathspec: ['.changeset'], git }).filter((file) => !file.endsWith('/README.md')),
  );

  assertChangesetCoversChangedPackages({ changedPackages, addedChangesets });

  console.log(
    changedPackages.length === 0
      ? 'Changeset coverage verified: no publishable package changed'
      : `Changeset coverage verified: ${changedPackages.join(', ')}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    verifyChangesetCoverage();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
