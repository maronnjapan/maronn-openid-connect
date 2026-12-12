import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  assertEveryPackageIsTypechecked,
  assertLintGateIsBacked,
  assertLocalMapJobFollowsCi,
  assertMapFollowsTests,
  assertMapSharesPreviewGroup,
  assertPreviewCleanupCoversEveryPullRequest,
  assertRootScriptsCoverApps,
  assertStaticVerificationGate,
  assertWorkflowVerifiesEveryPullRequest,
  assertWorkflowVerifiesMainPush,
  parseWorkflow,
} from './verify-ci-gate.mjs';

const workflowWith = (yaml) => parseWorkflow(yaml);

const CI_WORKFLOW = [
  'name: CI',
  '',
  'on:',
  '  pull_request:',
  '  push:',
  '    branches: [main]',
  '',
  'jobs:',
  '  test:',
  '    runs-on: ubuntu-latest',
  '    steps:',
  '      - uses: actions/checkout@v7',
  '',
  '      - name: Build packages',
  '        run: pnpm run build',
  '',
  '      - name: Type check',
  '        run: pnpm run typecheck',
  '',
  '      - name: Unit & Integration tests',
  '        run: pnpm run test:ci',
  '',
].join('\n');

describe('parseWorkflow', () => {
  it('should parse nested mappings into nested objects', () => {
    const workflow = parseWorkflow(['jobs:', '  test:', '    runs-on: ubuntu-latest', ''].join('\n'));

    assert.deepEqual(workflow, { jobs: { test: { 'runs-on': 'ubuntu-latest' } } });
  });

  it('should parse a flow sequence into an array', () => {
    const workflow = parseWorkflow(['on:', '  push:', '    branches: [main, release]', ''].join('\n'));

    assert.deepEqual(workflow, { on: { push: { branches: ['main', 'release'] } } });
  });

  it('should parse a block sequence of scalars into an array', () => {
    const workflow = parseWorkflow(['branches:', '  - main', '  - release', ''].join('\n'));

    assert.deepEqual(workflow, { branches: ['main', 'release'] });
  });

  it('should parse a block sequence of mappings into an array of objects', () => {
    const workflow = parseWorkflow(
      ['steps:', '  - uses: actions/checkout@v7', '  - name: Build', '    run: pnpm run build', ''].join(
        '\n',
      ),
    );

    assert.deepEqual(workflow, {
      steps: [{ uses: 'actions/checkout@v7' }, { name: 'Build', run: 'pnpm run build' }],
    });
  });

  it('should keep newlines when parsing a block scalar value', () => {
    const workflow = parseWorkflow(
      ['path: |', '  tests/e2e/playwright-report', '  tests/e2e/test-results', 'name: reports', ''].join(
        '\n',
      ),
    );

    assert.deepEqual(workflow, {
      path: 'tests/e2e/playwright-report\ntests/e2e/test-results',
      name: 'reports',
    });
  });

  it('should ignore comment lines and blank lines', () => {
    const workflow = parseWorkflow(
      ['# leading comment', '', 'on:', '  # nested comment', '  push:', '    branches: [main]', ''].join(
        '\n',
      ),
    );

    assert.deepEqual(workflow, { on: { push: { branches: ['main'] } } });
  });

  it('should strip surrounding quotes from a scalar value', () => {
    const workflow = parseWorkflow(["node-version: '22'", ''].join('\n'));

    assert.deepEqual(workflow, { 'node-version': '22' });
  });

  it('should keep an expression value containing a colon intact', () => {
    const workflow = parseWorkflow(
      ['concurrency:', '  group: ci-${{ github.workflow }}-${{ github.ref }}', ''].join('\n'),
    );

    assert.deepEqual(workflow, { concurrency: { group: 'ci-${{ github.workflow }}-${{ github.ref }}' } });
  });

  it('should read a key with nothing under it as an empty string, and a missing key as undefined', () => {
    const workflow = parseWorkflow(['on:', '  pull_request:', '  push:', '    branches: [main]', ''].join('\n'));

    assert.deepEqual(workflow, { on: { pull_request: '', push: { branches: ['main'] } } });
    assert.equal(workflow.on.merge_group, undefined);
  });
});

describe('assertWorkflowVerifiesEveryPullRequest', () => {
  const pullRequest = (...lines) => workflowWith(['on:', '  pull_request:', ...lines, '  push:', '    branches: [main]', ''].join('\n'));

  it('should accept a pull request trigger that takes every base branch', () => {
    assert.doesNotThrow(() => assertWorkflowVerifiesEveryPullRequest(workflowWith(CI_WORKFLOW)));
    assert.doesNotThrow(() => assertWorkflowVerifiesEveryPullRequest(pullRequest('    types: [opened, synchronize, reopened]')));
    assert.doesNotThrow(() => assertWorkflowVerifiesEveryPullRequest(pullRequest("    branches: ['**']")));
    assert.doesNotThrow(() => assertWorkflowVerifiesEveryPullRequest(workflowWith(['on: [push, pull_request]', ''].join('\n'))));
    assert.doesNotThrow(() => assertWorkflowVerifiesEveryPullRequest(workflowWith(['on: pull_request', ''].join('\n'))));
  });

  it('should reject a pull request trigger that runs only on pull requests into main', () => {
    assert.throws(
      () => assertWorkflowVerifiesEveryPullRequest(pullRequest('    branches: [main]')),
      new Error(
        'CI ワークフローの pull_request が base ブランチを絞っています（on.pull_request.branches（main））。' +
          'PR は前の PR のブランチを base にして積み重ねることがあり、絞った外の base の PR にはテストも地図も走りません。' +
          'on.pull_request から branches と branches-ignore を外してください（branches を `**` だけにしても構いません）。',
      ),
    );
  });

  it('should reject a pull request trigger that leaves some base branches out', () => {
    assert.throws(
      () => assertWorkflowVerifiesEveryPullRequest(pullRequest("    branches-ignore: ['ccr-*']")),
      /on\.pull_request\.branches-ignore（ccr-\*）/,
    );
    assert.throws(
      () => assertWorkflowVerifiesEveryPullRequest(pullRequest('    branches:', "      - '**'", "      - '!ccr-*'")),
      /on\.pull_request\.branches（\*\*, !ccr-\*）/,
    );
  });

  it('should reject a workflow without a pull request trigger', () => {
    const workflow = workflowWith(['on:', '  push:', '    branches: [main]', ''].join('\n'));

    assert.throws(
      () => assertWorkflowVerifiesEveryPullRequest(workflow),
      new Error(
        'CI ワークフローが pull request で起動しません。on に pull_request を追加してください。' +
          'PR の変更がマージ前に検査されず、地図のプレビューも作られません。',
      ),
    );
  });

  it('should reject a workflow whose trigger, written as one event or a list of them, is not a pull request', () => {
    assert.throws(() => assertWorkflowVerifiesEveryPullRequest(workflowWith(['on: push', ''].join('\n'))), /CI ワークフローが pull request で起動しません。/);
    assert.throws(() => assertWorkflowVerifiesEveryPullRequest(workflowWith(['on: [push, workflow_dispatch]', ''].join('\n'))), /CI ワークフローが pull request で起動しません。/);
  });
});

describe('assertWorkflowVerifiesMainPush', () => {
  it('should accept a workflow triggered by main pushes', () => {
    assert.doesNotThrow(() => {
      assertWorkflowVerifiesMainPush(workflowWith(CI_WORKFLOW));
    });
  });

  it('should reject a workflow without a push trigger', () => {
    const workflow = workflowWith(['on:', '  pull_request:', ''].join('\n'));

    assert.throws(
      () => assertWorkflowVerifiesMainPush(workflow),
      new Error(
        'CI ワークフローが main への push で起動しません。on.push.branches に main を追加してください。' +
          'PR を経由しない直接 push が無検査のまま release.yml の publish 経路へ流れ込みます。',
      ),
    );
  });

  it('should reject a push trigger that does not cover main', () => {
    const workflow = workflowWith(['on:', '  pull_request:', '  push:', '    branches: [develop]', ''].join('\n'));

    assert.throws(() => assertWorkflowVerifiesMainPush(workflow), /on\.push\.branches に main/);
  });
});

describe('assertStaticVerificationGate', () => {
  it('should accept a job that builds, type checks, then tests in that order', () => {
    assert.doesNotThrow(() => {
      assertStaticVerificationGate(workflowWith(CI_WORKFLOW));
    });
  });

  it('should reject a job that runs tests without building the packages', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Type check',
        '        run: pnpm run typecheck',
        '      - name: Unit & Integration tests',
        '        run: pnpm run test:ci',
        '',
      ].join('\n'),
    );

    assert.throws(
      () => assertStaticVerificationGate(workflow),
      new Error(
        'CI の test ジョブに `pnpm run build` を実行するステップがありません。' +
          'vitest は都度 transform するためビルド破綻を検知できず、' +
          'build が初めて走るのが publish 直前になります。',
      ),
    );
  });

  it('should reject a job that runs tests without type checking', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Build packages',
        '        run: pnpm run build',
        '      - name: Unit & Integration tests',
        '        run: pnpm run test:ci',
        '',
      ].join('\n'),
    );

    assert.throws(
      () => assertStaticVerificationGate(workflow),
      /CI の test ジョブに `pnpm run typecheck` を実行するステップがありません。/,
    );
  });

  it('should reject a job that type checks before building the packages', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Type check',
        '        run: pnpm run typecheck',
        '      - name: Build packages',
        '        run: pnpm run build',
        '      - name: Unit & Integration tests',
        '        run: pnpm run test:ci',
        '',
      ].join('\n'),
    );

    assert.throws(
      () => assertStaticVerificationGate(workflow),
      new Error(
        'CI の test ジョブは `pnpm run build` -> `pnpm run typecheck` -> `pnpm run test:ci` の順で' +
          '実行してください。build を先に置くのは samples / experimental の型解決が core の' +
          'ビルド成果物 (dist) に依存するためで、typecheck を先に置くのは重いテストより先に' +
          '静的エラーで落とすためです。',
      ),
    );
  });

  it('should reject a workflow that has no job running the test suite', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  dependency-audit:',
        '    steps:',
        '      - name: Audit',
        '        run: pnpm audit --audit-level=high',
        '',
      ].join('\n'),
    );

    assert.throws(
      () => assertStaticVerificationGate(workflow),
      new Error('CI に `pnpm run test:ci` を実行するジョブがありません。'),
    );
  });
});

describe('assertEveryPackageIsTypechecked', () => {
  it('should accept packages that all define a typecheck script', () => {
    assert.doesNotThrow(() => {
      assertEveryPackageIsTypechecked([
        { name: '@maronn-openid-connect/core', scripts: { typecheck: 'tsc --noEmit' } },
        { name: '@maronn-openid-connect/cli', scripts: { typecheck: 'tsc --noEmit' } },
      ]);
    });
  });

  it('should reject a package without a typecheck script', () => {
    assert.throws(
      () =>
        assertEveryPackageIsTypechecked([
          { name: '@maronn-openid-connect/core', scripts: { build: 'tsc' } },
          { name: '@maronn-openid-connect/cli', scripts: { typecheck: 'tsc --noEmit' } },
        ]),
      new Error(
        'typecheck スクリプトを持たないパッケージがあります: @maronn-openid-connect/core。' +
          'pnpm --filter は該当スクリプトを持たないパッケージを黙って読み飛ばすため、' +
          'そのパッケージの型エラーが CI をすり抜けます。',
      ),
    );
  });

  it('should list every package that is missing a typecheck script', () => {
    assert.throws(
      () =>
        assertEveryPackageIsTypechecked([
          { name: '@maronn-openid-connect/core', scripts: {} },
          { name: '@maronn-openid-connect/cli', scripts: {} },
        ]),
      /@maronn-openid-connect\/core, @maronn-openid-connect\/cli/,
    );
  });

  it('should reject a package without a scripts field', () => {
    assert.throws(
      () => assertEveryPackageIsTypechecked([{ name: '@maronn-openid-connect/core' }]),
      /@maronn-openid-connect\/core/,
    );
  });
});

describe('assertLintGateIsBacked', () => {
  it('should accept a workflow that does not run lint at all', () => {
    assert.doesNotThrow(() => {
      assertLintGateIsBacked(workflowWith(CI_WORKFLOW), [{ name: '@maronn-openid-connect/core', scripts: {} }]);
    });
  });

  it('should accept a lint step backed by a package lint script', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Lint',
        '        run: pnpm run lint',
        '',
      ].join('\n'),
    );

    assert.doesNotThrow(() => {
      assertLintGateIsBacked(workflow, [{ name: '@maronn-openid-connect/core', scripts: { lint: 'eslint .' } }]);
    });
  });

  it('should accept a lint step backed by a root lint script that runs a checker', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Lint',
        '        run: pnpm run lint',
        '',
      ].join('\n'),
    );

    assert.doesNotThrow(() => {
      assertLintGateIsBacked(workflow, [{ name: '@maronn-openid-connect/core', scripts: {} }], {
        scripts: { lint: 'node .github/scripts/lint-import-boundaries.mjs' },
      });
    });
  });

  it('should reject a lint step that no package and no root checker implements', () => {
    const workflow = workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Lint',
        '        run: pnpm run lint',
        '',
      ].join('\n'),
    );

    assert.throws(
      () =>
        assertLintGateIsBacked(workflow, [{ name: '@maronn-openid-connect/core', scripts: {} }], {
          scripts: { lint: 'pnpm --filter "./packages/*" lint' },
        }),
      new Error(
        'CI が `pnpm run lint` を実行していますが、packages/* と apps/* のどのパッケージにも ' +
          'lint スクリプトがなく、ルートの lint も検査スクリプトを実行していません。' +
          'pnpm --filter は対象が 0 件でも成功するため、この Lint ステップは常に緑になり何も検証しません。',
      ),
    );
  });
});

describe('assertRootScriptsCoverApps', () => {
  const coveringScripts = {
    typecheck: 'pnpm --filter "./packages/*" typecheck && pnpm --filter "./apps/*" typecheck',
    'test:ci': 'pnpm run test:ci-gate && pnpm --filter "./packages/*" test && pnpm --filter "./apps/*" test',
  };

  it('should accept root typecheck and test:ci scripts that run the apps', () => {
    assert.doesNotThrow(() => {
      assertRootScriptsCoverApps({ scripts: coveringScripts }, ['@maronn-openid-connect/app-hono']);
    });
  });

  it('should accept any root scripts when there are no apps', () => {
    assert.doesNotThrow(() => {
      assertRootScriptsCoverApps({ scripts: { typecheck: 'pnpm --filter "./packages/*" typecheck' } }, []);
    });
  });

  it('should reject a root typecheck script that leaves the apps out', () => {
    assert.throws(
      () =>
        assertRootScriptsCoverApps(
          { scripts: { ...coveringScripts, typecheck: 'pnpm --filter "./packages/*" typecheck' } },
          ['@maronn-openid-connect/app-hono'],
        ),
      new Error(
        'ルートの typecheck スクリプトが apps/* を対象にしていません（--filter "./apps/*" typecheck）。' +
          'apps は CLI が生成コードを抽出する元なので、その型エラーは生成物の型エラーになります。',
      ),
    );
  });

  it('should reject a root test:ci script that leaves the apps out', () => {
    assert.throws(
      () =>
        assertRootScriptsCoverApps(
          { scripts: { ...coveringScripts, 'test:ci': 'pnpm --filter "./packages/*" test' } },
          ['@maronn-openid-connect/app-hono'],
        ),
      new Error(
        'ルートの test:ci スクリプトが apps/* を対象にしていません（--filter "./apps/*" test）。' +
          'apps の単体テストが CI で走らなくなります。',
      ),
    );
  });
});

describe('assertMapFollowsTests', () => {
  const mapJob = (needs) =>
    [
      '  map:',
      ...(needs === undefined ? [] : [`    needs: ${needs}`]),
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - name: Build the map',
      '        run: pnpm run build:map',
      '',
    ].join('\n');

  it('should accept a map job that waits for the job that runs the tests', () => {
    assert.doesNotThrow(() => assertMapFollowsTests(workflowWith(`${CI_WORKFLOW}${mapJob('test')}`)));
    assert.doesNotThrow(() => assertMapFollowsTests(workflowWith(`${CI_WORKFLOW}${mapJob('[test]')}`)));
  });

  it('should accept a workflow without a map job', () => {
    assert.doesNotThrow(() => assertMapFollowsTests(workflowWith(CI_WORKFLOW)));
  });

  it('should reject a map job that runs beside the tests', () => {
    assert.throws(
      () => assertMapFollowsTests(workflowWith(`${CI_WORKFLOW}${mapJob(undefined)}`)),
      new Error(
        'CI の map ジョブは `pnpm run build:map` を実行しますが、`pnpm run test:ci` を実行する test ジョブを needs に持っていません。' +
          '地図はテストの結果と到達をテストのジョブの出力から読むため、そのジョブの後に走らせてください。',
      ),
    );
  });
});

describe('assertLocalMapJobFollowsCi', () => {
  const MEASURED = '          MARONN_REACH: 1';
  const workflowOf = ({ testEnvironment = MEASURED, e2eEnvironment = MEASURED, mapSteps = [] } = {}) =>
    workflowWith(
      [
        'jobs:',
        '  test:',
        '    steps:',
        '      - name: Unit & Integration tests',
        ...(testEnvironment === null ? [] : ['        env:', testEnvironment]),
        '        run: pnpm run test:ci',
        '      - name: E2E tests',
        ...(e2eEnvironment === null ? [] : ['        env:', e2eEnvironment]),
        '        run: pnpm run test:e2e',
        '  map:',
        '    needs: test',
        '    steps:',
        '      - name: Install dependencies',
        '        run: pnpm install --frozen-lockfile',
        '      - name: Build the map',
        '        env:',
        '          MAP_BASE: base',
        '          MAP_PR: 1',
        '        run: pnpm run build:map',
        '      - name: Check the map',
        '        run: |',
        '          pnpm run map:build-libraries',
        '          pnpm run map:typecheck && pnpm run map:test',
        '      - name: Install Playwright browsers for the map',
        '        run: pnpm --filter map exec playwright install --with-deps chromium',
        '      - name: Deploy',
        '        run: node .github/scripts/map-preview.mjs deploy',
        ...mapSteps,
        '',
      ].join('\n'),
    );
  const ROOT_PACKAGE = {
    scripts: {
      'test:ci': 'pnpm run test:ci-gate && pnpm run test:packages && pnpm run test:apps',
      'test:map-job': 'node .github/scripts/map-job.mjs',
    },
  };
  const STEPS = [
    {
      id: 'measure',
      commands: ['pnpm run test:packages', 'pnpm run test:apps', 'pnpm run test:e2e'],
      environment: { MARONN_REACH: '1', MARONN_TEST_REPORTS: '/reports' },
    },
    { id: 'map', commands: ['pnpm run build:map'], environment: { MAP_BASE: 'origin/main' } },
    {
      id: 'map-checks',
      commands: ['pnpm run map:build-libraries', 'pnpm run map:typecheck', 'pnpm run map:test'],
      environment: {},
    },
  ];

  it('should accept local steps that run the commands of the map job and measure what CI measures', () => {
    assert.doesNotThrow(() => assertLocalMapJobFollowsCi(workflowOf(), ROOT_PACKAGE, STEPS));
  });

  it('should accept a workflow without a map job', () => {
    assert.doesNotThrow(() => assertLocalMapJobFollowsCi(workflowWith(CI_WORKFLOW), { scripts: {} }, []));
  });

  it('should reject a repository without the script that runs the local steps', () => {
    assert.throws(
      () => assertLocalMapJobFollowsCi(workflowOf(), { scripts: { 'test:ci': ROOT_PACKAGE.scripts['test:ci'] } }, STEPS),
      new Error(
        'ルートの package.json に `node .github/scripts/map-job.mjs` を実行する script がありません。' +
          'CI の map ジョブだけが落とす検査を、PR を出す前に手元で走らせる道がなくなります。',
      ),
    );
  });

  it('should reject a command of the map job the local steps do not run', () => {
    const workflow = workflowOf({ mapSteps: ['      - name: E2E tests of the map', '        run: pnpm run map:e2e'] });

    assert.throws(
      () => assertLocalMapJobFollowsCi(workflow, ROOT_PACKAGE, STEPS),
      new Error(
        'CI の map ジョブは `pnpm run map:e2e` を実行しますが、手元の検査（.github/scripts/map-job.mjs の mapJobSteps）にありません。' +
          '手元で通った変更が CI で落ちるので、同じコマンドを段に足してください。',
      ),
    );
  });

  it('should reject a variable of the map build the local steps do not pass', () => {
    const steps = STEPS.map((step) => (step.id === 'map' ? { ...step, environment: {} } : step));

    assert.throws(
      () => assertLocalMapJobFollowsCi(workflowOf(), ROOT_PACKAGE, steps),
      new Error(
        'CI の map ジョブは `pnpm run build:map` に MAP_BASE を渡しますが、手元の検査（.github/scripts/map-job.mjs の mapJobSteps）は渡しません。' +
          '地図のビルドが CI と違う入力で検査することになります。',
      ),
    );
  });

  it('should reject local steps that measure no reach', () => {
    const steps = STEPS.map((step) => (step.id === 'measure' ? { ...step, environment: {} } : step));

    assert.throws(
      () => assertLocalMapJobFollowsCi(workflowOf(), ROOT_PACKAGE, steps),
      new Error(
        '手元の検査（.github/scripts/map-job.mjs の mapJobSteps）に、MARONN_REACH を渡して到達を計る段がありません。' +
          '到達が無いと、関連するテストの検査が CI より緩くなります。',
      ),
    );
  });

  it('should reject a measured command that is not a part of test:ci', () => {
    const rootPackage = { scripts: { ...ROOT_PACKAGE.scripts, 'test:ci': 'pnpm run test:ci-gate && pnpm run test:packages' } };

    assert.throws(
      () => assertLocalMapJobFollowsCi(workflowOf(), rootPackage, STEPS),
      new Error(
        '手元の検査が到達を計る `pnpm run test:apps` は、ルートの package.json の test:ci にありません。' +
          'CI が計るテストと手元が計るテストがずれます。',
      ),
    );
  });

  it('should reject a workflow that runs the tests without measuring their reach', () => {
    assert.throws(
      () => assertLocalMapJobFollowsCi(workflowOf({ testEnvironment: null }), ROOT_PACKAGE, STEPS),
      new Error(
        'CI に、MARONN_REACH を渡して `pnpm run test:ci` を実行するステップがありません。' +
          '手元の検査（.github/scripts/map-job.mjs）は、CI がこのコマンドで到達を計ることを前提にしています。',
      ),
    );
    assert.throws(
      () => assertLocalMapJobFollowsCi(workflowOf({ e2eEnvironment: null }), ROOT_PACKAGE, STEPS),
      new Error(
        'CI に、MARONN_REACH を渡して `pnpm run test:e2e` を実行するステップがありません。' +
          '手元の検査（.github/scripts/map-job.mjs）は、CI がこのコマンドで到達を計ることを前提にしています。',
      ),
    );
  });
});

describe('assertMapSharesPreviewGroup', () => {
  const GROUP = 'map-preview-${{ github.event.pull_request.number || github.ref }}';
  const mapJob = (group, cancel = 'false') =>
    [
      '  map:',
      '    needs: test',
      '    runs-on: ubuntu-latest',
      ...(group === undefined ? [] : ['    concurrency:', `      group: ${group}`, `      cancel-in-progress: ${cancel}`]),
      '    steps:',
      '      - name: Build the map',
      '        run: pnpm run build:map',
      '',
    ].join('\n');
  const preview = (group) =>
    workflowWith(['name: Map Preview', '', 'concurrency:', `  group: ${group}`, '  cancel-in-progress: false', '', 'jobs:', '  cleanup:', '    runs-on: ubuntu-latest', ''].join('\n'));

  it('should accept a map job in the group of the preview cleanup, queued', () => {
    assert.doesNotThrow(() => assertMapSharesPreviewGroup(workflowWith(`${CI_WORKFLOW}${mapJob(GROUP)}`), preview(GROUP)));
  });

  it('should accept a workflow without a map job or without the cleanup', () => {
    assert.doesNotThrow(() => assertMapSharesPreviewGroup(workflowWith(CI_WORKFLOW), preview(GROUP)));
    assert.doesNotThrow(() => assertMapSharesPreviewGroup(workflowWith(`${CI_WORKFLOW}${mapJob(undefined)}`), undefined));
  });

  it('should reject a map job outside the group, or one that cancels the cleanup', () => {
    assert.throws(() => assertMapSharesPreviewGroup(workflowWith(`${CI_WORKFLOW}${mapJob(undefined)}`), preview(GROUP)), /concurrency の group（なし）/);
    assert.throws(() => assertMapSharesPreviewGroup(workflowWith(`${CI_WORKFLOW}${mapJob('map-${{ github.ref }}')}`), preview(GROUP)), /一致していない/);
    assert.throws(() => assertMapSharesPreviewGroup(workflowWith(`${CI_WORKFLOW}${mapJob(GROUP, 'true')}`), preview(GROUP)), /cancel-in-progress が false ではありません/);
  });
});

describe('assertPreviewCleanupCoversEveryPullRequest', () => {
  const MAP_JOB = ['  map:', '    needs: test', '    runs-on: ubuntu-latest', '    steps:', '      - name: Build the map', '        run: pnpm run build:map', ''].join('\n');
  const preview = (...on) => workflowWith(['name: Map Preview', '', ...on, '', 'jobs:', '  cleanup:', '    runs-on: ubuntu-latest', ''].join('\n'));

  it('should accept a cleanup on the pull requests of every base branch that are closed', () => {
    assert.doesNotThrow(() => assertPreviewCleanupCoversEveryPullRequest(workflowWith(`${CI_WORKFLOW}${MAP_JOB}`), preview('on:', '  pull_request:', '    types: [closed]')));
  });

  it('should accept a workflow without a map job or without the cleanup', () => {
    const intoMain = preview('on:', '  pull_request:', '    branches: [main]', '    types: [closed]');
    assert.doesNotThrow(() => assertPreviewCleanupCoversEveryPullRequest(workflowWith(CI_WORKFLOW), intoMain));
    assert.doesNotThrow(() => assertPreviewCleanupCoversEveryPullRequest(workflowWith(`${CI_WORKFLOW}${MAP_JOB}`), undefined));
  });

  it('should reject a cleanup only of the pull requests into main', () => {
    assert.throws(
      () => assertPreviewCleanupCoversEveryPullRequest(workflowWith(`${CI_WORKFLOW}${MAP_JOB}`), preview('on:', '  pull_request:', '    branches: [main]', '    types: [closed]')),
      new Error(
        'map-preview.yml の pull_request が base ブランチを絞っています（on.pull_request.branches（main））。' +
          'CI の地図のジョブはどの base の PR にもプレビューを作るので、絞った外の base の PR を閉じても、そのプレビューが消えずに残ります。' +
          'on.pull_request から branches と branches-ignore を外してください。',
      ),
    );
  });

  it('should reject a cleanup that does not run on pull requests', () => {
    assert.throws(
      () => assertPreviewCleanupCoversEveryPullRequest(workflowWith(`${CI_WORKFLOW}${MAP_JOB}`), preview('on:', '  workflow_dispatch:')),
      new Error(
        'map-preview.yml が pull request で起動しません。CI の地図のジョブが作った PR のプレビューが、PR を閉じても消えずに残ります。' +
          'on.pull_request（types: [closed]）を追加してください。',
      ),
    );
  });
});
