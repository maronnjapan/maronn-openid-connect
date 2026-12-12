/**
 * CI の map ジョブが落とす検査を、手元で CI と同じコマンドで走らせる。
 *
 * map ジョブは、test ジョブが計ったテストごとの到達（work/test-reports）を読んで地図をビルドし、
 * エンドポイントに届く変更に、関連するテストの変更も、テストを変えない理由も無いと落ちる。
 * 地図の型検査とテスト、地図の E2E を走らせるのも、このジョブだけである。
 * `pnpm run lint`、`pnpm run typecheck`、`pnpm test` は到達を計らず、地図もビルドしないので、
 * この失敗は PR を出して CI が走るまで見えなかった。
 *
 * ここでは、test ジョブの計測と map ジョブの検査を、一つのコマンドの段（mapJobSteps）に並べる。
 * 段のコマンドは ci.yml のステップと同じ文字列で持ち、ずれは verify-ci-gate.mjs
 * （assertLocalMapJobFollowsCi）が落とす。
 *
 * 使い方（リポジトリのルートで、pnpm install の後）:
 *
 *   pnpm run test:map-job                        すべての段を走らせる
 *   pnpm run test:map-job --base origin/<base>   main でない base と比べる
 *   pnpm run test:map-job --from map             計った報告を使い、地図のビルドから走らせる
 *   pnpm run test:map-job --to map-checks        地図の E2E の手前で終える
 *   pnpm run test:map-job --e2e                  OP の E2E の到達も計る（Playwright のブラウザが要る）
 *
 * CI と違うところ:
 *
 * - CI は PR のマージコミットを base の SHA と比べる。ここは作業ツリーを --base（既定は origin/main）と比べる。
 *   手元の base が古いと結果が変わるので、先に git fetch する。
 * - --e2e を付けないと、OP の E2E の到達を計らない。到達の無い E2E のテストは、リクエストするエンドポイントで
 *   関連を決める（packages/test-catalog の diff.ts）ので、E2E のテストだけを関連するテストにした変更は、
 *   CI のほうが厳しく見る。
 * - プレビューのデプロイと PR のコメントはしない。
 *
 * 地図の E2E は Playwright の Chromium を使う。その版を落とせない機械では、MAP_E2E_CHROMIUM に
 * 機械にある Chromium の実行ファイルを渡す（apps/map/playwright.config.ts）。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 計った報告を置く場所。ci.yml の MARONN_TEST_REPORTS、MAP_TEST_REPORTS と同じ。 */
const REPORTS_DIRECTORY = 'work/test-reports';

/** PR の base を言わないときに比べる先。 */
export const DEFAULT_BASE = 'origin/main';

/** 変更の履歴を読む先。ci.yml の MAP_HISTORY_BASE と同じ。 */
const HISTORY_BASE = 'origin/main';

/** OP の E2E。ci.yml の「E2E tests」のステップと同じで、--e2e を付けたときだけ計る。 */
export const E2E_COMMAND = 'pnpm run test:e2e';

/**
 * ci.yml の map ジョブが「Build the map」に渡す変数のうち、手元で渡さないもの。
 * どれも PR のページとコメントに載せる情報で、検査の結果を変えない。
 */
export const CI_ONLY_MAP_ENVIRONMENT = ['MAP_PR', 'MAP_PR_TITLE', 'MAP_PR_URL', 'MAP_PULLS'];

const USAGE = [
  '使い方: pnpm run test:map-job [--base <ref>] [--from <段>] [--to <段>] [--e2e]',
  '',
  '  --base <ref>  比べる先（既定は origin/main）。PR の base が main でないときに渡す',
  '  --from <段>   この段から走らせる（前の段の出力は残っているものを使う）',
  '  --to <段>     この段で終える',
  '  --e2e         OP の E2E の到達も計る（Playwright のブラウザが要る）',
].join('\n');

/**
 * 段を、走らせる順に返す。
 *
 * `commands` は ci.yml のステップと同じ文字列で、シェルに渡す。`environment` はその段のコマンドに足す変数である。
 * `clears` は段の前に消すディレクトリ、`needsReach` は段の前に到達の報告があることを確かめるディレクトリである。
 */
export function mapJobSteps({ root, base = DEFAULT_BASE, e2e = false }) {
  const reports = join(root, REPORTS_DIRECTORY);
  return [
    {
      id: 'build',
      title: 'ライブラリをビルドする（test ジョブの Build packages）',
      commands: ['pnpm run build'],
      environment: {},
    },
    {
      id: 'measure',
      title: 'テストごとの到達を計る（test ジョブの MARONN_REACH=1）',
      commands: [
        'pnpm --filter "./packages/*" test',
        'pnpm --filter "./apps/*" test',
        ...(e2e ? [E2E_COMMAND] : []),
      ],
      environment: { MARONN_REACH: '1', MARONN_TEST_REPORTS: reports },
      // 前に計った報告が残ると、別のブランチの到達で関連するテストを決めてしまう。
      clears: reports,
    },
    {
      id: 'map',
      title: '地図をビルドし、変更の説明と関連するテストを検査する（map ジョブの Build the map）',
      commands: ['pnpm run build:map'],
      environment: { MAP_BASE: base, MAP_HISTORY_BASE: HISTORY_BASE, MAP_TEST_REPORTS: reports },
      // 報告が無くても地図は作れるが、到達が無いと関連するテストの検査が CI より緩くなる。
      needsReach: reports,
    },
    {
      id: 'map-checks',
      title: '地図の型検査とテスト（map ジョブの Check map types and layout）',
      commands: [
        'pnpm --filter @maronn-openid-connect/core --filter @maronn-openid-connect/experimental --filter @maronn-openid-connect/google-login run build',
        'pnpm --filter @maronn-openid-connect/map typecheck',
        'pnpm --filter @maronn-openid-connect/map test',
      ],
      environment: {},
    },
    {
      id: 'map-e2e',
      title: '地図の E2E（map ジョブの E2E tests of the map）',
      commands: ['pnpm --filter @maronn-openid-connect/map test:e2e'],
      environment: {},
      hint:
        'ブラウザが無いときは pnpm --filter @maronn-openid-connect/map exec playwright install chromium で入れます。' +
        'その版を落とせない機械では、MAP_E2E_CHROMIUM に機械にある Chromium の実行ファイルを渡します。',
    },
  ];
}

/** 引数の値を読む。`--base x` と `--base=x` のどちらでも渡せる。 */
function valueOf(name, argv, index) {
  const argument = argv[index];
  if (argument.startsWith(`${name}=`)) return { value: argument.slice(name.length + 1), next: index + 1 };
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} に値がありません。\n\n${USAGE}`);
  return { value, next: index + 2 };
}

/** コマンドの引数を読む。知らない引数は、使い方を添えて断る。 */
export function parseArguments(argv) {
  const options = { base: undefined, from: undefined, to: undefined, e2e: false, help: false };
  let index = 0;
  while (index < argv.length) {
    const argument = argv[index];
    const name = argument.split('=')[0];
    if (argument === '--e2e') {
      options.e2e = true;
      index += 1;
    } else if (argument === '--help' || argument === '-h') {
      options.help = true;
      index += 1;
    } else if (name === '--base' || name === '--from' || name === '--to') {
      const { value, next } = valueOf(name, argv, index);
      options[name.slice(2)] = value;
      index = next;
    } else {
      throw new Error(`知らない引数です: ${argument}\n\n${USAGE}`);
    }
  }
  return options;
}

/** `from` から `to` までの段を返す。段の名前が無いときと、順が逆のときは断る。 */
export function selectSteps(steps, { from, to }) {
  const position = (id, option) => {
    if (id === undefined) return undefined;
    const found = steps.findIndex((step) => step.id === id);
    if (found === -1) {
      throw new Error(`${option} の段 "${id}" はありません。段は ${steps.map((step) => step.id).join('、')} です。`);
    }
    return found;
  };
  const first = position(from, '--from') ?? 0;
  const last = position(to, '--to') ?? steps.length - 1;
  if (first > last) throw new Error(`--from の段 "${from}" は --to の段 "${to}" より後にあります。`);
  return steps.slice(first, last + 1);
}

/** 報告のディレクトリに、Vitest が計った到達（reach/vitest-*.jsonl）があるか。 */
export function hasMeasuredReach(reports, { exists = existsSync, list = readdirSync } = {}) {
  const reach = join(reports, 'reach');
  if (!exists(reach)) return false;
  return list(reach).some((name) => name.startsWith('vitest-') && name.endsWith('.jsonl'));
}

/** コマンドをシェルで走らせ、終了コードを返す。出力はそのまま見せる。 */
function runInShell(command, { root, environment }) {
  const result = spawnSync(command, {
    cwd: root,
    env: { ...process.env, ...environment },
    shell: true,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

/** git の参照がコミットを指すか。 */
function resolvesToCommit(reference, { root }) {
  const result = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${reference}^{commit}`], {
    cwd: root,
    stdio: 'ignore',
  });
  return result.status === 0;
}

/**
 * 段を順に走らせ、終了コードを返す。落ちた段で止まり、どの段のどのコマンドが落ちたかと、続きからの走らせ方を言う。
 *
 * `tools` は、コマンドの実行、参照の確認、ディレクトリの削除、到達の報告の確認を差し替えるためのもので、
 * テストが使う。
 */
export function runMapJob({ root, argv, environment = process.env, log = console.log, tools = {} }) {
  const run = tools.run ?? runInShell;
  const resolves = tools.resolves ?? resolvesToCommit;
  const remove = tools.remove ?? ((directory) => rmSync(directory, { recursive: true, force: true }));
  const measured = tools.measured ?? hasMeasuredReach;

  const options = parseArguments(argv);
  if (options.help) {
    log(USAGE);
    return 0;
  }
  const base = options.base ?? (environment.MAP_BASE || DEFAULT_BASE);
  const steps = selectSteps(mapJobSteps({ root, base, e2e: options.e2e }), options);

  if (steps.some((step) => step.id === 'map')) {
    for (const reference of new Set([base, HISTORY_BASE])) {
      if (!resolves(reference, { root })) {
        throw new Error(
          `比べる先 ${reference} が手元にありません。git fetch origin <ブランチ> で取ってから走らせてください。`,
        );
      }
    }
  }

  for (const step of steps) {
    log(`\n=== [${step.id}] ${step.title} ===`);
    if (step.clears !== undefined) remove(step.clears);
    if (step.needsReach !== undefined && !measured(step.needsReach)) {
      throw new Error(
        `${step.needsReach} に計った到達がありません。--from measure から走らせて、計ってください。`,
      );
    }
    for (const command of step.commands) {
      log(`\n$ ${command}`);
      const status = run(command, { root, environment: step.environment });
      if (status !== 0) {
        log(`\n[${step.id}] が落ちました: ${command}（終了コード ${status}）`);
        if (step.hint !== undefined) log(step.hint);
        log(`直したら、pnpm run test:map-job --from ${step.id} で続きから走らせられます。`);
        return status;
      }
    }
  }

  log(`\nCI の map ジョブと同じ検査が通りました（${steps.map((step) => step.id).join(' → ')}、比べた先は ${base}）。`);
  if (!options.e2e && steps.some((step) => step.id === 'measure')) {
    log('OP の E2E の到達は計っていません。E2E のテストだけを関連するテストにした変更は、--e2e で確かめます。');
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
    process.exit(runMapJob({ root, argv: process.argv.slice(2) }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
