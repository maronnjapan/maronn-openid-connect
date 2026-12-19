/**
 * リリースの決まりを検証する。
 *
 * - experimental の bump が patch だけであること（{@link assertExperimentalReleasesAreAlwaysPatch}）
 * - private パッケージをバージョニングしないこと（{@link assertPrivatePackagesAreNotVersioned}）
 * - experimental と google-login が core に依存しないこと（{@link assertDoesNotDependOnCore}）。
 *   両者は core を使わずに npm へ出す（RELEASE.md「experimental と google-login は core に依存しない」）
 * - core をパッケージにしないこと（{@link assertNoCorePackage}）と、どのパッケージも core に依存しないこと
 *   （{@link assertNoPackageDependsOnCore}）。core のソースは apps/hono/src/oidc-provider/core にあり、
 *   CLI が生成するコードに写す（RELEASE.md「core は npm へ出さない」）
 * - release.yml の changesets/action が @changesets/cli と組む major であること
 *   （{@link assertChangesetsActionMatchesCli}）。組み合わせが外れると publish は成功したまま、
 *   タグ・GitHub Release・provenance 検証が黙って止まる
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { parseWorkflow } from './verify-ci-gate.mjs';

const CORE = '@maronn-openid-connect/core';
const EXPERIMENTAL = '@maronn-openid-connect/experimental';
const GOOGLE_LOGIN = '@maronn-openid-connect/google-login';

/**
 * core に依存せずに npm へ出すパッケージ。
 *
 * experimental は、core から使う関数の写しを `packages/experimental/src/internal/` に持つ。
 * google-login は core を使わない。core に依存しないパッケージを増やしたらここに足す。
 */
export const CORE_FREE_PACKAGES = [
  { name: EXPERIMENTAL, manifestPath: 'packages/experimental/package.json' },
  { name: GOOGLE_LOGIN, manifestPath: 'packages/google-login/package.json' },
];

/**
 * changeset の frontmatter から `パッケージ名 -> bump 種別` を読み出す。
 * 本文中に同じ形の行があっても拾わないよう、最初の `---` ブロックだけを見る。
 */
export function parseChangesetBumps(content) {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return {};

  const bumps = {};
  for (const line of lines.slice(1)) {
    if (line.trim() === '---') break;
    const match = line.match(/^\s*['"]?(@?[^'":]+)['"]?\s*:\s*['"]?(major|minor|patch)['"]?\s*$/);
    if (match) bumps[match[1]] = match[2];
  }
  return bumps;
}

/**
 * experimental の bump は常に patch であることを強制する。
 *
 * experimental のリリースは `packages/experimental/src` の変更を検出して changeset を
 * 自動生成する運用（`.github/scripts/ensure-experimental-changeset.mjs`）にしており、
 * 「どんな変更でも patch を 1 つ上げるだけ」に固定することで、Version Packages PR の
 * マージ忘れで複数の変更がたまっても 1 回の patch に吸収されるようにしている。
 * 手書きの changeset が minor / major を指定するとこの前提が崩れるため CI で弾く。
 *
 * google-login はこの対象外。手書きの changeset で semver（0.x）を進める。
 */
export function assertExperimentalReleasesAreAlwaysPatch(changesets) {
  const nonPatch = changesets.filter(
    ({ bumps }) => bumps[EXPERIMENTAL] !== undefined && bumps[EXPERIMENTAL] !== 'patch',
  );
  if (nonPatch.length === 0) return;

  const files = nonPatch.map(({ file, bumps }) => `${file} (${bumps[EXPERIMENTAL]})`).join(', ');
  throw new Error(
    `${EXPERIMENTAL} を patch 以外で上げる changeset (${files}) があります。` +
      'experimental のバージョンは変更内容に関わらず patch 固定です。' +
      'リリースは src の変更から changeset を自動生成する運用のため、' +
      'bump 種別を patch に直してください（RELEASE.md「experimental の自動 publish」）。',
  );
}

/**
 * private パッケージを Changesets のバージョニング対象から外していることを強制する。
 *
 * `samples/*`・`tests/*`・`docs/*` は npm へ publish しない検証用のワークスペースだが、
 * Changesets は既定（`privatePackages.version: true`）だと private パッケージも
 * バージョニングの対象にする。samples は core / experimental を `workspace:*` で参照して
 * いるため、`updateInternalDependencies` の連鎖で毎回 patch が積まれ、
 * 「Version Packages」PR の Releases 一覧に
 * `@maronn-openid-connect/sample-hono-cloudflare@0.0.7` のような、**利用者が npm から
 * 取得できないパッケージのバージョンアップ**が並ぶ。リリース PR は「今回 npm に出るもの」を
 * 読む場所なので、出ないものが混ざると publish 対象の判別ができなくなる。
 *
 * publish 対象かどうかは `package.json` の `private` が唯一の情報源なので、
 * samples を名前で列挙する（`ignore`）のではなく private 全体を対象外にする。
 * 新しい sample やテスト用ワークスペースを足しても設定を触らなくて済む。
 */
export function assertPrivatePackagesAreNotVersioned(changesetConfig) {
  // `privatePackages: false` は `{ version: false, tag: false }` の省略形（@changesets/config）
  if (changesetConfig.privatePackages === false) return;
  if (changesetConfig.privatePackages?.version === false) return;

  throw new Error(
    '.changeset/config.json で private パッケージがバージョニング対象のままです。' +
      '`privatePackages.version` を false にしてください。' +
      'true（既定値）のままだと samples / tests / docs も Changesets のバージョン上げ対象になり、' +
      'npm へ publish しないパッケージのバージョンアップが「Version Packages」PR に並んで、' +
      '今回 publish されるパッケージを読み取れなくなります。',
  );
}

function packageLabel(packageJson) {
  return packageJson.name ?? '(name 未設定のパッケージ)';
}

const DEPENDENCY_FIELDS = ['dependencies', 'peerDependencies', 'devDependencies', 'optionalDependencies'];

/**
 * パッケージが core に依存しないことを強制する。
 *
 * `dependencies`、`peerDependencies`、`devDependencies`、`optionalDependencies` のどれにも core を書かない。
 * experimental と google-login は core を使わずに npm へ出すので、peer に core があると、
 * 利用者は使われない core を入れることになる。
 */
export function assertDoesNotDependOnCore(packageJson) {
  const fields = DEPENDENCY_FIELDS.filter((field) => packageJson[field]?.[CORE] !== undefined);
  if (fields.length === 0) return;

  throw new Error(
    `${packageLabel(packageJson)} は ${CORE} を ${fields.join(', ')} に書いてはいけません。` +
      'このパッケージは core を使わずに npm へ出します。' +
      'core の関数が要るときは、experimental と同じく写しをパッケージの中に持ってください' +
      '（RELEASE.md「experimental と google-login は core に依存しない」）。',
  );
}

/**
 * core をパッケージにしないことを強制する。
 *
 * core のソースは apps/hono/src/oidc-provider/core にあり、CLI が生成するコードの core/ に写す。
 * ワークスペースに core という名前のパッケージを置くと、private にしても、core の置き場所が
 * 二つに見える（RELEASE.md「core は npm へ出さない」）。
 *
 * @param manifests ワークスペースのパッケージ（`packages/*`、`apps/*`、`samples/*`）の package.json
 */
export function assertNoCorePackage(manifests) {
  if (!manifests.some((manifest) => manifest.name === CORE)) return;

  throw new Error(
    `${CORE} という名前のパッケージを置いてはいけません。` +
      'core のソースは apps/hono/src/oidc-provider/core にあり、CLI が生成するコードに写します' +
      '（RELEASE.md「core は npm へ出さない」）。',
  );
}

/**
 * どのパッケージも core に依存しないことを強制する。
 *
 * `dependencies`、`peerDependencies`、`devDependencies`、`optionalDependencies` のどれにも core を書かない。
 * core はワークスペースのパッケージではないので、依存に書くと、npm に残る古い core が入る。
 * apps は core を相対パスで import し、生成するコードは core/ を持つ。
 *
 * @param manifests ワークスペースのパッケージ（`packages/*`、`apps/*`、`samples/*`）の package.json
 */
export function assertNoPackageDependsOnCore(manifests) {
  const dependents = manifests
    .map((manifest) => ({
      name: packageLabel(manifest),
      fields: DEPENDENCY_FIELDS.filter((field) => manifest[field]?.[CORE] !== undefined),
    }))
    .filter(({ fields }) => fields.length > 0);
  if (dependents.length === 0) return;

  throw new Error(
    `${CORE} に依存しているパッケージがあります: ` +
      `${dependents.map(({ name, fields }) => `${name}（${fields.join(', ')}）`).join('、')}。` +
      'core はパッケージではないので、npm に残る古い core が入ります。' +
      'apps は core を apps/hono/src/oidc-provider/core から相対パスで import してください。' +
      'npm へ出すパッケージで core の関数が要るときは、experimental と同じく写しをパッケージの中に持ってください' +
      '（RELEASE.md「core は npm へ出さない」）。',
  );
}

/** ワークスペースのパッケージ（`packages/*`、`apps/*`、`samples/*`）の package.json を読む。 */
function readPackageManifests(repositoryRoot) {
  return ['packages', 'apps', 'samples'].flatMap((directory) => {
    const root = join(repositoryRoot, directory);
    if (!existsSync(root)) return [];
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'package.json')))
      .map((entry) => JSON.parse(readFileSync(join(root, entry.name, 'package.json'), 'utf8')));
  });
}

const CHANGESETS_CLI = '@changesets/cli';
const CHANGESETS_ACTION = 'changesets/action';

/**
 * changesets/action の major ごとの、組み合わせる @changesets/cli の major と入出力名。
 *
 * changesets/action は changeset publish が何を publish したかを CLI の出力から読み取り、
 * それをもとに、タグを push し、GitHub Release を作り、published / published-packages を出力する。
 * 読み取り方は major ごとに違う。
 *
 * - v1 は CLI v2 が stdout に出す `New tag: <name>@<version>` 行を拾う
 * - v2 は CLI v3 が環境変数 CHANGESETS_OUTPUT のファイルに書く git-tag イベントを読む
 *   （CLI v3 は `New tag:` 行を出さない）
 *
 * 組み合わせを外すと publish は成功したまま action が「何も publish されなかった」と判断し、
 * run は成功で終わってタグ・GitHub Release・provenance 検証が黙って止まる。Dependabot が
 * @changesets/cli だけを 2.31.1 → 3.0.1 に上げた 2026-09-03 から、changesets/action@v1 のまま
 * 7 週間この状態が続いた（RELEASE.md「@changesets/cli と changesets/action は major を揃えて上げる」）。
 *
 * 入出力名は v2 で kebab-case に改名された。存在しない入力は警告だけで無視され、存在しない出力の
 * 参照は空文字列に評価されるので、どちらも major ごとの action.yml の名前と突き合わせる。
 * changesets/action の major を上げるときは、その action.yml の inputs / outputs をここへ足す。
 */
export const CHANGESETS_ACTION_INTERFACES = {
  1: {
    cliMajor: 2,
    inputs: [
      'github-token',
      'publish',
      'version',
      'cwd',
      'commit',
      'title',
      'setupGitUser',
      'createGithubReleases',
      'commitMode',
      'branch',
      'prDraft',
    ],
    outputs: ['published', 'publishedPackages', 'hasChangesets', 'pullRequestNumber'],
  },
  2: {
    cliMajor: 3,
    inputs: [
      'github-token',
      'publish-script',
      'version-script',
      'commit-message',
      'pr-title',
      'pr-draft',
      'pr-base-branch',
      'create-github-releases',
      'push-git-tags',
      'push-with-git-cli',
      'cwd',
    ],
    outputs: ['published', 'published-packages', 'has-changesets', 'pr-number'],
  },
};

/**
 * ルートの package.json が宣言する @changesets/cli の range（`^3.0.2` など）から major を読む。
 * 複数の major にまたがる range は、どの changesets/action と組むかが決まらないので読まない。
 */
export function parseChangesetsCliMajor(range) {
  const match =
    typeof range === 'string' ? range.trim().match(/^[\^~]?(\d+)\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/) : null;

  if (match === null) {
    throw new Error(
      `ルートの package.json の ${CHANGESETS_CLI} "${range}" から major を読み取れません。` +
        '`^X.Y.Z` の形で宣言してください（組み合わせる changesets/action の major が決まらないため）。',
    );
  }
  return Number(match[1]);
}

/** release.yml の中で changesets/action を使うステップを 1 つ探す。 */
export function findChangesetsActionStep(workflow) {
  const steps = Object.values(workflow?.jobs ?? {}).flatMap((job) =>
    Array.isArray(job?.steps) ? job.steps : [],
  );
  const found = steps.filter(
    (step) => typeof step?.uses === 'string' && step.uses.startsWith(`${CHANGESETS_ACTION}@`),
  );

  if (found.length === 0) {
    throw new Error(
      `release.yml に ${CHANGESETS_ACTION} を使うステップがありません。` +
        'sub-action（changesets/action/publish など）へ移したなら、assertChangesetsActionMatchesCli を' +
        'その構成に合わせて書き換えてください。',
    );
  }
  if (found.length > 1) {
    throw new Error(
      `release.yml に ${CHANGESETS_ACTION} を使うステップが ${found.length} 個あります。` +
        'assertChangesetsActionMatchesCli は 1 個を前提にしているので、構成に合わせて書き換えてください。',
    );
  }
  return found[0];
}

/** `changesets/action@v2`・`changesets/action@v2.1.2` から major を読む。commit SHA で固定した参照からは読めない。 */
export function parseChangesetsActionMajor(uses) {
  const match = uses.match(/^changesets\/action@v(\d+)(?:\.\d+){0,2}$/);

  if (match === null) {
    throw new Error(
      `release.yml の "${uses}" から ${CHANGESETS_ACTION} の major を読み取れません。` +
        `\`${CHANGESETS_ACTION}@vN\` の形で参照してください。`,
    );
  }
  return Number(match[1]);
}

/** workflow の本文から `steps.<id>.outputs.<name>` の形で参照している出力名を集める。コメント行は見ない。 */
export function collectStepOutputReferences(workflowText, stepId) {
  const body = workflowText
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n');
  const escapedStepId = stepId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`steps\\.${escapedStepId}\\.outputs\\.([A-Za-z0-9_-]+)`, 'g');

  return [...new Set([...body.matchAll(pattern)].map((match) => match[1]))];
}

/**
 * release.yml の changesets/action が、ルートの package.json の @changesets/cli と組む major であり、
 * その major の action.yml にある入出力だけを使っていることを強制する。
 *
 * Dependabot は @changesets/cli と changesets/action を別々の PR で上げる。片方だけをマージしても
 * CI もリリースも緑のまま壊れるので、組み合わせが外れた PR をここで赤くする。
 *
 * @param cliRange ルートの package.json が宣言する @changesets/cli の range
 * @param workflow `parseWorkflow` で読んだ release.yml
 * @param workflowText release.yml の本文（出力の参照を拾うため）
 */
export function assertChangesetsActionMatchesCli({ cliRange, workflow, workflowText }) {
  const cliMajor = parseChangesetsCliMajor(cliRange);
  const step = findChangesetsActionStep(workflow);
  const actionMajor = parseChangesetsActionMajor(step.uses);
  const pairedActionMajor = Object.entries(CHANGESETS_ACTION_INTERFACES)
    .filter(([, actionInterface]) => actionInterface.cliMajor === cliMajor)
    .map(([major]) => Number(major))[0];

  if (pairedActionMajor === undefined) {
    throw new Error(
      `${CHANGESETS_CLI} v${cliMajor} と組む ${CHANGESETS_ACTION} の major が登録されていません。` +
        `${CHANGESETS_ACTION} の CHANGELOG で ${CHANGESETS_CLI} v${cliMajor} に対応する major を確かめ、` +
        'その action.yml の inputs / outputs を CHANGESETS_ACTION_INTERFACES に足したうえで release.yml を移行してください。' +
        '移行しないまま publish すると、action が publish を検出できずにタグ・GitHub Release・provenance 検証が止まります' +
        '（RELEASE.md「@changesets/cli と changesets/action は major を揃えて上げる」）。',
    );
  }

  if (actionMajor !== pairedActionMajor) {
    throw new Error(
      `release.yml は ${step.uses} を使っていますが、${CHANGESETS_CLI} v${cliMajor} と組むのは ` +
        `${CHANGESETS_ACTION}@v${pairedActionMajor} です。` +
        'changesets/action は changeset publish の出力から publish を検出するので、組み合わせが外れると' +
        ' publish は成功したまま、タグの push・GitHub Release の作成・provenance 検証が黙って止まります。' +
        'Dependabot が片方だけを上げた PR なら、もう片方も同じ PR で移行してください' +
        '（RELEASE.md「@changesets/cli と changesets/action は major を揃えて上げる」）。',
    );
  }

  const { inputs, outputs } = CHANGESETS_ACTION_INTERFACES[actionMajor];

  const unknownInputs = Object.keys(step.with ?? {}).filter((name) => !inputs.includes(name));
  if (unknownInputs.length > 0) {
    throw new Error(
      `release.yml が ${step.uses} に無い入力を渡しています: ${unknownInputs.join(', ')}。` +
        'GitHub Actions は未知の入力を警告だけで無視するため、publish-script などが渡らないまま run が成功します。' +
        `v${actionMajor} の入力は ${inputs.join(', ')} です。`,
    );
  }

  if (typeof step.id !== 'string' || step.id.length === 0) {
    throw new Error(
      `release.yml の ${step.uses} のステップに id がありません。` +
        'provenance 検証と publish の到達チェックは、このステップの出力を steps.<id>.outputs で読みます。',
    );
  }

  const unknownOutputs = collectStepOutputReferences(workflowText, step.id).filter(
    (name) => !outputs.includes(name),
  );
  if (unknownOutputs.length > 0) {
    throw new Error(
      `release.yml が ${step.uses} に無い出力を参照しています: ${unknownOutputs.join(', ')}。` +
        '存在しない出力は空文字列に評価されるので、provenance 検証などが前提とする値が届きません。' +
        `v${actionMajor} の出力は ${outputs.join(', ')} です。`,
    );
  }
}

export function readChangesets(changesetDirectory) {
  return readdirSync(changesetDirectory)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .map((file) => ({
      file,
      bumps: parseChangesetBumps(readFileSync(join(changesetDirectory, file), 'utf8')),
    }));
}

function verifyReleaseContract() {
  const repositoryRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

  const changesets = readChangesets(join(repositoryRoot, '.changeset'));
  const changesetConfig = JSON.parse(
    readFileSync(join(repositoryRoot, '.changeset/config.json'), 'utf8'),
  );

  assertExperimentalReleasesAreAlwaysPatch(changesets);
  assertPrivatePackagesAreNotVersioned(changesetConfig);

  for (const { manifestPath } of CORE_FREE_PACKAGES) {
    assertDoesNotDependOnCore(JSON.parse(readFileSync(join(repositoryRoot, manifestPath), 'utf8')));
  }
  const manifests = readPackageManifests(repositoryRoot);
  assertNoCorePackage(manifests);
  assertNoPackageDependsOnCore(manifests);

  const rootPackageJson = JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8'));
  const releaseWorkflowText = readFileSync(join(repositoryRoot, '.github/workflows/release.yml'), 'utf8');
  assertChangesetsActionMatchesCli({
    cliRange:
      rootPackageJson.devDependencies?.[CHANGESETS_CLI] ?? rootPackageJson.dependencies?.[CHANGESETS_CLI],
    workflow: parseWorkflow(releaseWorkflowText),
    workflowText: releaseWorkflowText,
  });

  console.log(
    `Release contract verified: no package named ${CORE}, no package depending on ${CORE} ` +
      `(${CORE_FREE_PACKAGES.map(({ name }) => name).join(', ')} included), ` +
      'experimental patch-only bumps, private packages excluded from versioning ' +
      `and ${CHANGESETS_ACTION} paired with ${CHANGESETS_CLI}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    verifyReleaseContract();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
