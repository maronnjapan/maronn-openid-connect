/**
 * CI の「静的検証ゲート」が成立していることを検証する。
 *
 * 構文的に壊れたコード（未解決コンフリクトマーカー）が main に入り、
 * @maronn-openid-connect/core と @maronn-openid-connect/cli がビルド不能なまま残ったことがある。
 * 原因は単一の作業ミスではなく、CI の構成そのものにあった。
 *
 *   1. ci.yml のトリガが pull_request だけで、main への直接 push が一度も検査されない
 *   2. typecheck がコメントアウトされたまま運用されている
 *   3. build が CI のどのジョブでも走らず、ビルド破綻が publish 直前まで露見しない
 *
 * また、pull_request を main 向けに絞っていたため、前の PR のブランチを base にして積み重ねた PR には
 * テストも地図のプレビューも走らなかった。
 *
 * ゲートは「一度直せば終わり」ではなく、外されたら気づける必要がある。
 * ここでは ci.yml と map-preview.yml と packages/*・apps/* の package.json とルートの package.json を突き合わせ、
 * ゲートが機能する形で残っていることをテストとして固定する。
 *
 * この検査は、過去に main へビルド不能なコードが入った回帰を防ぐ。
 *
 * map ジョブだけが走らせる検査（計った到達で決める関連するテスト、地図の型検査とテスト、地図の E2E）は、
 * lint、typecheck、テストを手元で通しても見えず、PR を出してから落ちたことがある。
 * 手元でその検査を走らせるコマンド（`pnpm run test:map-job`、map-job.mjs）が ci.yml と同じコマンドを
 * 走らせ続けることも、ここで固定する。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { CI_ONLY_MAP_ENVIRONMENT, E2E_COMMAND, mapJobSteps } from './map-job.mjs';

const MAIN_BRANCH = 'main';
const BUILD_COMMAND = 'pnpm run build';
const TYPECHECK_COMMAND = 'pnpm run typecheck';
const TEST_COMMAND = 'pnpm run test:ci';
const LINT_COMMAND = 'pnpm run lint';

/** build -> typecheck -> test:ci の順で並んでいることを要求する。 */
const REQUIRED_STEP_ORDER = [BUILD_COMMAND, TYPECHECK_COMMAND, TEST_COMMAND];

const MISSING_STEP_REASON = {
  [BUILD_COMMAND]:
    'vitest は都度 transform するためビルド破綻を検知できず、' +
    'build が初めて走るのが publish 直前になります。',
  [TYPECHECK_COMMAND]:
    'vitest は型エラーで落ちないケースがあり、型エラーが CI をすり抜けます。',
  [TEST_COMMAND]: 'テストが書かれていることと常に実行され緑であることは別です。',
};

/**
 * GitHub Actions のワークフロー YAML を、本スクリプトが必要とする範囲で読む。
 *
 * production の dependencies には外部ライブラリを入れない方針であり、
 * ここで扱う構文（入れ子マッピング / ブロックシーケンス / フローシーケンス /
 * ブロックスカラー / コメント）に限定した最小の読み取りを行う。
 */
export function parseWorkflow(text) {
  const lines = text.split(/\r?\n/).map((line) => ({
    indent: line.length - line.trimStart().length,
    trimmed: line.trim(),
    raw: line,
  }));

  const cursor = { index: 0 };
  const value = parseNode(lines, cursor, 0);
  return value === undefined ? {} : value;
}

function skipIgnorableLines(lines, cursor) {
  while (cursor.index < lines.length) {
    const { trimmed } = lines[cursor.index];
    if (trimmed !== '' && !trimmed.startsWith('#')) return;
    cursor.index += 1;
  }
}

function parseNode(lines, cursor, indent) {
  skipIgnorableLines(lines, cursor);
  if (cursor.index >= lines.length) return undefined;

  const line = lines[cursor.index];
  if (line.indent < indent) return undefined;

  return isSequenceItem(line.trimmed)
    ? parseSequence(lines, cursor, line.indent)
    : parseMapping(lines, cursor, line.indent);
}

function isSequenceItem(trimmed) {
  return trimmed === '-' || trimmed.startsWith('- ');
}

function parseSequence(lines, cursor, indent) {
  const items = [];

  for (;;) {
    skipIgnorableLines(lines, cursor);
    if (cursor.index >= lines.length) break;

    const line = lines[cursor.index];
    if (line.indent !== indent || !isSequenceItem(line.trimmed)) break;

    const content = line.trimmed.slice(1).trim();
    if (content === '') {
      cursor.index += 1;
      items.push(parseNode(lines, cursor, indent + 1) ?? null);
      continue;
    }

    // `- name: Build` のような要素は、`- ` を字下げに読み替えると
    // 続く同じ字下げの行と 1 つのマッピングになる。
    const itemIndent = indent + 2;
    lines[cursor.index] = { indent: itemIndent, trimmed: content, raw: line.raw };
    items.push(
      content.includes(':')
        ? parseMapping(lines, cursor, itemIndent)
        : consumeScalarItem(lines, cursor, content),
    );
  }

  return items;
}

function consumeScalarItem(lines, cursor, content) {
  cursor.index += 1;
  return parseScalar(content);
}

function parseMapping(lines, cursor, indent) {
  const mapping = {};

  for (;;) {
    skipIgnorableLines(lines, cursor);
    if (cursor.index >= lines.length) break;

    const line = lines[cursor.index];
    if (line.indent !== indent || isSequenceItem(line.trimmed)) break;

    const separator = line.trimmed.indexOf(':');
    if (separator === -1) break;

    const key = line.trimmed.slice(0, separator).trim();
    const rest = line.trimmed.slice(separator + 1).trim();
    cursor.index += 1;

    if (rest === '') {
      mapping[key] = parseNode(lines, cursor, indent + 1) ?? '';
      continue;
    }
    if (isBlockScalarHeader(rest)) {
      mapping[key] = parseBlockScalar(lines, cursor, indent);
      continue;
    }
    mapping[key] = parseScalar(rest);
  }

  return mapping;
}

function isBlockScalarHeader(rest) {
  return /^[|>][+-]?$/.test(rest);
}

function parseBlockScalar(lines, cursor, indent) {
  const collected = [];

  while (cursor.index < lines.length) {
    const line = lines[cursor.index];
    if (line.trimmed !== '' && line.indent <= indent) break;
    collected.push(line.trimmed);
    cursor.index += 1;
  }

  while (collected.length > 0 && collected[collected.length - 1] === '') collected.pop();
  return collected.join('\n');
}

function parseScalar(value) {
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    return inner === '' ? [] : inner.split(',').map((entry) => parseScalar(entry.trim()));
  }
  if (
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2) ||
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  return value;
}

/**
 * ワークフローのトリガの設定を返す。トリガが無ければ undefined、設定を持たないトリガ
 * （`pull_request:` だけの行、`on: [push, pull_request]`、`on: pull_request`）は空文字列を返す。
 */
function triggerOf(workflow, event) {
  const on = workflow?.on;
  if (Array.isArray(on)) return on.includes(event) ? '' : undefined;
  if (typeof on === 'string') return on === event ? '' : undefined;
  return on?.[event];
}

function triggerBranches(workflow, event) {
  const branches = triggerOf(workflow, event)?.branches;
  if (Array.isArray(branches)) return branches;
  return typeof branches === 'string' ? [branches] : [];
}

/** すべてのブランチに合う branches のパターン。 */
const EVERY_BRANCH = '**';

/**
 * pull_request のトリガが base ブランチを絞る設定を `branches（main）` の形で返す。
 * branches も branches-ignore も無いとき、branches が `**` を含み除外（`!`）を持たないときは
 * すべての base を取るので undefined を返す。
 */
function baseBranchFilter(trigger) {
  if (trigger === null || typeof trigger !== 'object') return undefined;
  for (const key of ['branches', 'branches-ignore']) {
    if (trigger[key] === undefined) continue;
    const patterns = (Array.isArray(trigger[key]) ? trigger[key] : [trigger[key]]).map(String);
    const every = key === 'branches' && patterns.includes(EVERY_BRANCH) && !patterns.some((pattern) => pattern.startsWith('!'));
    if (!every) return `${key}（${patterns.join(', ')}）`;
  }
  return undefined;
}

/**
 * CI ワークフローが、base ブランチを絞らない pull_request で起動することを要求する。
 * PR は前の PR のブランチを base にして積み重ねることがあり、base を main に絞ると、
 * その PR にはテストも地図（プレビューとコメント）も走らない。
 */
export function assertWorkflowVerifiesEveryPullRequest(workflow) {
  const trigger = triggerOf(workflow, 'pull_request');
  if (trigger === undefined) {
    throw new Error(
      'CI ワークフローが pull request で起動しません。on に pull_request を追加してください。' +
        'PR の変更がマージ前に検査されず、地図のプレビューも作られません。',
    );
  }

  const filter = baseBranchFilter(trigger);
  if (filter !== undefined) {
    throw new Error(
      `CI ワークフローの pull_request が base ブランチを絞っています（on.pull_request.${filter}）。` +
        'PR は前の PR のブランチを base にして積み重ねることがあり、絞った外の base の PR にはテストも地図も走りません。' +
        `on.pull_request から branches と branches-ignore を外してください（branches を \`${EVERY_BRANCH}\` だけにしても構いません）。`,
    );
  }
}

/** CI ワークフローが main への push で起動することを要求する。 */
export function assertWorkflowVerifiesMainPush(workflow) {
  if (!triggerBranches(workflow, 'push').includes(MAIN_BRANCH)) {
    throw new Error(
      'CI ワークフローが main への push で起動しません。on.push.branches に main を追加してください。' +
        'PR を経由しない直接 push が無検査のまま release.yml の publish 経路へ流れ込みます。',
    );
  }
}

function jobRunCommands(job) {
  const steps = Array.isArray(job?.steps) ? job.steps : [];
  return steps
    .map((step) => step?.run)
    .filter((run) => typeof run === 'string')
    .map((run) => run.trim());
}

function findJobRunning(workflow, command) {
  const jobs = workflow?.jobs ?? {};
  for (const [name, job] of Object.entries(jobs)) {
    if (jobRunCommands(job).includes(command)) return { name, job };
  }
  return undefined;
}

export function assertStaticVerificationGate(workflow) {
  const testJob = findJobRunning(workflow, TEST_COMMAND);
  if (testJob === undefined) {
    throw new Error(`CI に \`${TEST_COMMAND}\` を実行するジョブがありません。`);
  }

  const commands = jobRunCommands(testJob.job);
  for (const required of REQUIRED_STEP_ORDER) {
    if (!commands.includes(required)) {
      throw new Error(
        `CI の ${testJob.name} ジョブに \`${required}\` を実行するステップがありません。` +
          MISSING_STEP_REASON[required],
      );
    }
  }

  const positions = REQUIRED_STEP_ORDER.map((required) => commands.indexOf(required));
  const isOrdered = positions.every((position, index) => index === 0 || positions[index - 1] < position);
  if (!isOrdered) {
    throw new Error(
      `CI の ${testJob.name} ジョブは ` +
        REQUIRED_STEP_ORDER.map((command) => `\`${command}\``).join(' -> ') +
        ' の順で実行してください。build を先に置くのは samples / experimental の型解決が core の' +
        'ビルド成果物 (dist) に依存するためで、typecheck を先に置くのは重いテストより先に' +
        '静的エラーで落とすためです。',
    );
  }
}

const MAP_COMMAND = 'pnpm run build:map';

/** The names of the jobs a job waits for (`needs: test` or `needs: [test, lint]`). */
function needsOf(job) {
  const needs = job?.needs;
  if (Array.isArray(needs)) return needs.map(String);
  return typeof needs === 'string' ? [needs.trim()] : [];
}

/**
 * 地図（`pnpm run build:map`）を作るジョブが、テスト（`pnpm run test:ci`）を実行するジョブの後に走ることを要求する。
 * 同じビルドが作るテストのページ（apps/tests、地図の /tests/。テストの結果とテストごとの到達）は、そのジョブが
 * 書いた出力を読むためで、並べて走らせると結果の無いページができる（apps/map/docs/design-test-catalog.md「ワークフロー」）。
 */
export function assertMapFollowsTests(workflow) {
  const mapJob = findJobRunning(workflow, MAP_COMMAND);
  if (mapJob === undefined) return;
  const testJob = findJobRunning(workflow, TEST_COMMAND);
  if (testJob === undefined) return;
  if (mapJob.name === testJob.name) return;
  if (needsOf(mapJob.job).includes(testJob.name)) return;
  throw new Error(
    `CI の ${mapJob.name} ジョブは \`${MAP_COMMAND}\` を実行しますが、\`${TEST_COMMAND}\` を実行する ${testJob.name} ジョブを needs に持っていません。` +
      '地図はテストの結果と到達をテストのジョブの出力から読むため、そのジョブの後に走らせてください。',
  );
}

/**
 * 地図を作るジョブが、PR を閉じたときにプレビューを消す map-preview.yml と同じ concurrency の group で、
 * 打ち切らずに順に走ることを要求する。group が分かれると、test ジョブの間に閉じた PR のプレビューを
 * 削除が先に消し、後から地図のジョブが作り直して、消す者のいないプレビューが残る。
 */
export function assertMapSharesPreviewGroup(workflow, previewWorkflow) {
  const mapJob = findJobRunning(workflow, MAP_COMMAND);
  if (mapJob === undefined || previewWorkflow === undefined) return;
  const group = String(mapJob.job?.concurrency?.group ?? '').trim();
  const previewGroup = String(previewWorkflow?.concurrency?.group ?? '').trim();
  const queued = (concurrency) => String(concurrency?.['cancel-in-progress'] ?? 'false').trim() === 'false';
  if (group !== '' && group === previewGroup && queued(mapJob.job.concurrency) && queued(previewWorkflow.concurrency)) return;
  throw new Error(
    `CI の ${mapJob.name} ジョブの concurrency の group（${group || 'なし'}）が、map-preview.yml の group（${previewGroup || 'なし'}）と一致していないか、cancel-in-progress が false ではありません。` +
      'プレビューの作成と削除を同じ group で順に走らせないと、閉じた PR のプレビューが削除の後に作り直されて残ります。',
  );
}

/**
 * 地図を作るジョブがあるとき、PR を閉じたときにプレビューを消す map-preview.yml が、base ブランチを絞らない
 * pull_request で起動することを要求する。CI はどの base の PR にもプレビューを作るので、削除を main 向けに
 * 絞ると、絞った外の base の PR（積み重ねた PR）を閉じても、そのプレビューの Worker が消えずに残る。
 */
export function assertPreviewCleanupCoversEveryPullRequest(workflow, previewWorkflow) {
  if (findJobRunning(workflow, MAP_COMMAND) === undefined || previewWorkflow === undefined) return;
  const trigger = triggerOf(previewWorkflow, 'pull_request');
  if (trigger === undefined) {
    throw new Error(
      'map-preview.yml が pull request で起動しません。CI の地図のジョブが作った PR のプレビューが、PR を閉じても消えずに残ります。' +
        'on.pull_request（types: [closed]）を追加してください。',
    );
  }

  const filter = baseBranchFilter(trigger);
  if (filter !== undefined) {
    throw new Error(
      `map-preview.yml の pull_request が base ブランチを絞っています（on.pull_request.${filter}）。` +
        'CI の地図のジョブはどの base の PR にもプレビューを作るので、絞った外の base の PR を閉じても、そのプレビューが消えずに残ります。' +
        'on.pull_request から branches と branches-ignore を外してください。',
    );
  }
}

export function assertEveryPackageIsTypechecked(packageJsons) {
  const missing = packageJsons
    .filter((packageJson) => packageJson?.scripts?.typecheck === undefined)
    .map((packageJson) => packageJson.name);

  if (missing.length > 0) {
    throw new Error(
      `typecheck スクリプトを持たないパッケージがあります: ${missing.join(', ')}。` +
        'pnpm --filter は該当スクリプトを持たないパッケージを黙って読み飛ばすため、' +
        'そのパッケージの型エラーが CI をすり抜けます。',
    );
  }
}

/** ルートの lint が検査スクリプト（.github/scripts の import 境界 lint など）を直接実行しているか。 */
function runsChecker(rootPackageJson) {
  const lint = rootPackageJson?.scripts?.lint ?? '';
  return /(^|&&\s*)node\s/.test(lint);
}

export function assertLintGateIsBacked(workflow, packageJsons, rootPackageJson) {
  if (findJobRunning(workflow, LINT_COMMAND) === undefined) return;

  const implemented =
    packageJsons.some((packageJson) => packageJson?.scripts?.lint !== undefined) ||
    runsChecker(rootPackageJson);
  if (implemented) return;

  throw new Error(
    `CI が \`${LINT_COMMAND}\` を実行していますが、packages/* と apps/* のどのパッケージにも ` +
      'lint スクリプトがなく、ルートの lint も検査スクリプトを実行していません。' +
      'pnpm --filter は対象が 0 件でも成功するため、この Lint ステップは常に緑になり何も検証しません。',
  );
}

/**
 * apps/* は CLI が生成コードを抽出する元であり、ルートの typecheck と test:ci が
 * それを対象にしていることを要求する。packages/* だけを filter していると、
 * apps の型エラーと単体テストの失敗が CI をすり抜ける。
 */
export function assertRootScriptsCoverApps(rootPackageJson, appNames) {
  if (appNames.length === 0) return;

  const scripts = rootPackageJson?.scripts ?? {};
  if (!/--filter\s+"\.\/apps\/\*"\s+typecheck/.test(scripts.typecheck ?? '')) {
    throw new Error(
      'ルートの typecheck スクリプトが apps/* を対象にしていません（--filter "./apps/*" typecheck）。' +
        'apps は CLI が生成コードを抽出する元なので、その型エラーは生成物の型エラーになります。',
    );
  }
  if (!/--filter\s+"\.\/apps\/\*"\s+test(\s|$)/.test(scripts['test:ci'] ?? '')) {
    throw new Error(
      'ルートの test:ci スクリプトが apps/* を対象にしていません（--filter "./apps/*" test）。' +
        'apps の単体テストが CI で走らなくなります。',
    );
  }
}

const LOCAL_MAP_JOB_SCRIPT = 'node .github/scripts/map-job.mjs';

/** A `run` of a step, split into the commands it chains (lines and `&&`). */
function commandsOfRun(run) {
  return run
    .split(/\r?\n|&&/)
    .map((command) => command.trim())
    .filter((command) => command !== '');
}

/** The steps of a job that have a `run`, with the commands and the names of the variables of each. */
function runStepsOf(job) {
  const steps = Array.isArray(job?.steps) ? job.steps : [];
  return steps
    .filter((step) => typeof step?.run === 'string')
    .map((step) => ({
      commands: commandsOfRun(step.run),
      variables: step.env !== null && typeof step.env === 'object' ? Object.keys(step.env) : [],
    }));
}

/** CI の機械に依存とブラウザを入れるだけのコマンドか。手元では入っているものを使う。 */
function preparesTheRunner(command) {
  return /^pnpm install\b/.test(command) || /\bplaywright install\b/.test(command);
}

/**
 * 手元で map ジョブの検査を走らせるコマンド（`pnpm run test:map-job`、map-job.mjs の `mapJobSteps`）が、
 * ci.yml と同じコマンドを走らせることを要求する。
 *
 * - ルートの package.json に、map-job.mjs を走らせる script がある
 * - map ジョブが走らせる pnpm のコマンド（依存とブラウザを入れるものを除く）は、どれも手元の段にある
 * - map ジョブが地図のビルドに渡す `MAP_` の変数（PR のページとコメントに載せるだけのものを除く）は、手元でも渡す
 * - 手元で到達を計る Vitest のコマンドは、どれも `test:ci` の一部であり、CI はそのステップに `MARONN_REACH` を渡す
 * - 手元で `--e2e` が計る E2E のコマンドは、CI でも `MARONN_REACH` を渡して走る
 *
 * ずれると、手元で通った変更が CI で落ちるか、CI が見ない検査を手元だけで続けることになる。
 */
export function assertLocalMapJobFollowsCi(workflow, rootPackageJson, steps) {
  const mapJob = findJobRunning(workflow, MAP_COMMAND);
  if (mapJob === undefined) return;

  const scripts = Object.values(rootPackageJson?.scripts ?? {});
  if (!scripts.some((script) => script.includes(LOCAL_MAP_JOB_SCRIPT))) {
    throw new Error(
      `ルートの package.json に \`${LOCAL_MAP_JOB_SCRIPT}\` を実行する script がありません。` +
        'CI の map ジョブだけが落とす検査を、PR を出す前に手元で走らせる道がなくなります。',
    );
  }

  const localCommands = steps.flatMap((step) => step.commands);
  const mapSteps = runStepsOf(mapJob.job);
  for (const command of mapSteps.flatMap((step) => step.commands)) {
    if (!command.startsWith('pnpm ') || preparesTheRunner(command)) continue;
    if (!localCommands.includes(command)) {
      throw new Error(
        `CI の ${mapJob.name} ジョブは \`${command}\` を実行しますが、手元の検査（.github/scripts/map-job.mjs の mapJobSteps）にありません。` +
          '手元で通った変更が CI で落ちるので、同じコマンドを段に足してください。',
      );
    }
  }

  const localMapStep = steps.find((step) => step.commands.includes(MAP_COMMAND));
  const localVariables = Object.keys(localMapStep?.environment ?? {});
  const ciVariables = mapSteps
    .filter((step) => step.commands.includes(MAP_COMMAND))
    .flatMap((step) => step.variables)
    .filter((variable) => variable.startsWith('MAP_') && !CI_ONLY_MAP_ENVIRONMENT.includes(variable));
  for (const variable of ciVariables) {
    if (!localVariables.includes(variable)) {
      throw new Error(
        `CI の ${mapJob.name} ジョブは \`${MAP_COMMAND}\` に ${variable} を渡しますが、手元の検査（.github/scripts/map-job.mjs の mapJobSteps）は渡しません。` +
          '地図のビルドが CI と違う入力で検査することになります。',
      );
    }
  }

  const measuredStep = steps.find((step) => 'MARONN_REACH' in (step.environment ?? {}));
  if (measuredStep === undefined) {
    throw new Error(
      '手元の検査（.github/scripts/map-job.mjs の mapJobSteps）に、MARONN_REACH を渡して到達を計る段がありません。' +
        '到達が無いと、関連するテストの検査が CI より緩くなります。',
    );
  }
  const jobs = Object.values(workflow?.jobs ?? {});
  const measuredInCi = jobs
    .flatMap((job) => runStepsOf(job))
    .filter((step) => step.variables.includes('MARONN_REACH'))
    .flatMap((step) => step.commands);
  const testCiCommands = commandsOfRun(rootPackageJson?.scripts?.['test:ci'] ?? '');
  for (const command of measuredStep.commands) {
    if (command === E2E_COMMAND) continue;
    if (!testCiCommands.includes(command)) {
      throw new Error(
        `手元の検査が到達を計る \`${command}\` は、ルートの package.json の test:ci にありません。` +
          'CI が計るテストと手元が計るテストがずれます。',
      );
    }
  }
  for (const command of [TEST_COMMAND, E2E_COMMAND]) {
    if (!measuredInCi.includes(command)) {
      throw new Error(
        `CI に、MARONN_REACH を渡して \`${command}\` を実行するステップがありません。` +
          '手元の検査（.github/scripts/map-job.mjs）は、CI がこのコマンドで到達を計ることを前提にしています。',
      );
    }
  }
}

function readPackageJsons(packagesDirectory) {
  if (!existsSync(packagesDirectory)) return [];
  return readdirSync(packagesDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(packagesDirectory, entry.name, 'package.json'))
    .map((path) => JSON.parse(readFileSync(path, 'utf8')));
}

function verifyCiGate() {
  const repositoryRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
  const workflow = parseWorkflow(
    readFileSync(join(repositoryRoot, '.github/workflows/ci.yml'), 'utf8'),
  );
  const appPackageJsons = readPackageJsons(join(repositoryRoot, 'apps'));
  const packageJsons = [...readPackageJsons(join(repositoryRoot, 'packages')), ...appPackageJsons];
  const rootPackageJson = JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8'));
  const previewPath = join(repositoryRoot, '.github/workflows/map-preview.yml');
  const previewWorkflow = existsSync(previewPath) ? parseWorkflow(readFileSync(previewPath, 'utf8')) : undefined;

  assertWorkflowVerifiesEveryPullRequest(workflow);
  assertWorkflowVerifiesMainPush(workflow);
  assertStaticVerificationGate(workflow);
  assertMapFollowsTests(workflow);
  assertMapSharesPreviewGroup(workflow, previewWorkflow);
  assertPreviewCleanupCoversEveryPullRequest(workflow, previewWorkflow);
  assertLocalMapJobFollowsCi(workflow, rootPackageJson, mapJobSteps({ root: repositoryRoot, e2e: true }));
  assertEveryPackageIsTypechecked(packageJsons);
  assertLintGateIsBacked(workflow, packageJsons, rootPackageJson);
  assertRootScriptsCoverApps(
    rootPackageJson,
    appPackageJsons.map((packageJson) => packageJson.name),
  );

  console.log(
    'CI gate verified: pull requests of every base branch, main push trigger, build / typecheck / test order, the map after the tests and with the preview cleanup of every pull request, the local run of the map job (pnpm run test:map-job) with the commands of CI, typecheck coverage (packages and apps)',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    verifyCiGate();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
