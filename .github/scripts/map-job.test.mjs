import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { DEFAULT_BASE, hasMeasuredReach, mapJobSteps, parseArguments, runMapJob, selectSteps } from './map-job.mjs';

const ROOT = '/repository';
const REPORTS = join(ROOT, 'work/test-reports');

/** A run of the job with fakes for the shell, git and the file system; returns what it did. */
function runWith({ argv = [], environment = {}, failing, missing = [], measured = true } = {}) {
  const calls = [];
  const lines = [];
  const outcome = { calls, lines };
  try {
    outcome.status = runMapJob({
      root: ROOT,
      argv,
      environment,
      log: (line) => lines.push(line),
      tools: {
        run: (command, { environment: variables }) => {
          calls.push({ command, variables });
          return command === failing ? 3 : 0;
        },
        resolves: (reference) => !missing.includes(reference),
        remove: (directory) => calls.push({ removed: directory }),
        measured: () => measured,
      },
    });
  } catch (error) {
    outcome.error = error;
  }
  return outcome;
}

describe('mapJobSteps', () => {
  it('should measure the tests into the directory the map reads', () => {
    const steps = mapJobSteps({ root: ROOT });
    const measure = steps.find((step) => step.id === 'measure');
    const map = steps.find((step) => step.id === 'map');

    assert.deepEqual(measure.environment, { MARONN_REACH: '1', MARONN_TEST_REPORTS: REPORTS });
    assert.equal(measure.clears, REPORTS);
    assert.deepEqual(map.environment, {
      MAP_BASE: DEFAULT_BASE,
      MAP_HISTORY_BASE: 'origin/main',
      MAP_TEST_REPORTS: REPORTS,
    });
    assert.equal(map.needsReach, REPORTS);
  });

  it('should compare with the base it is given and keep the history on main', () => {
    const map = mapJobSteps({ root: ROOT, base: 'origin/stacked' }).find((step) => step.id === 'map');

    assert.equal(map.environment.MAP_BASE, 'origin/stacked');
    assert.equal(map.environment.MAP_HISTORY_BASE, 'origin/main');
  });

  it('should measure the E2E tests of the OP only when asked', () => {
    const commandsOf = (e2e) => mapJobSteps({ root: ROOT, e2e }).find((step) => step.id === 'measure').commands;

    assert.deepEqual(commandsOf(false), ['pnpm --filter "./packages/*" test', 'pnpm --filter "./apps/*" test']);
    assert.deepEqual(commandsOf(true), [
      'pnpm --filter "./packages/*" test',
      'pnpm --filter "./apps/*" test',
      'pnpm run test:e2e',
    ]);
  });
});

describe('parseArguments', () => {
  it('should read no arguments as a whole run against the default base', () => {
    assert.deepEqual(parseArguments([]), { base: undefined, from: undefined, to: undefined, e2e: false, help: false });
  });

  it('should read a value after the name and after an equals sign', () => {
    assert.deepEqual(parseArguments(['--base', 'origin/stacked', '--from=map', '--to', 'map-checks', '--e2e']), {
      base: 'origin/stacked',
      from: 'map',
      to: 'map-checks',
      e2e: true,
      help: false,
    });
  });

  it('should refuse an argument it does not know', () => {
    assert.throws(() => parseArguments(['--skip', 'map']), /^Error: 知らない引数です: --skip\n\n使い方: /);
  });

  it('should refuse a name without its value', () => {
    assert.throws(() => parseArguments(['--base', '--e2e']), /^Error: --base に値がありません。\n\n使い方: /);
    assert.throws(() => parseArguments(['--from']), /^Error: --from に値がありません。\n\n使い方: /);
  });
});

describe('selectSteps', () => {
  const steps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('should return every step without a range', () => {
    assert.deepEqual(selectSteps(steps, {}), steps);
  });

  it('should return the steps from the first to the last named, both included', () => {
    assert.deepEqual(selectSteps(steps, { from: 'b' }), [{ id: 'b' }, { id: 'c' }]);
    assert.deepEqual(selectSteps(steps, { to: 'b' }), [{ id: 'a' }, { id: 'b' }]);
    assert.deepEqual(selectSteps(steps, { from: 'b', to: 'b' }), [{ id: 'b' }]);
  });

  it('should refuse a step that does not exist', () => {
    assert.throws(
      () => selectSteps(steps, { from: 'x' }),
      new Error('--from の段 "x" はありません。段は a、b、c です。'),
    );
    assert.throws(() => selectSteps(steps, { to: 'x' }), new Error('--to の段 "x" はありません。段は a、b、c です。'));
  });

  it('should refuse a range that ends before it starts', () => {
    assert.throws(
      () => selectSteps(steps, { from: 'c', to: 'a' }),
      new Error('--from の段 "c" は --to の段 "a" より後にあります。'),
    );
  });
});

describe('hasMeasuredReach', () => {
  it('should find the reach a Vitest run wrote', () => {
    const tools = { exists: () => true, list: () => ['e2e-hono.jsonl', 'vitest-core.jsonl'] };

    assert.equal(hasMeasuredReach(REPORTS, tools), true);
  });

  it('should not take the reach of the E2E tests alone for a measured run', () => {
    const tools = { exists: () => true, list: () => ['e2e-hono.jsonl'] };

    assert.equal(hasMeasuredReach(REPORTS, tools), false);
  });

  it('should not find a reach where the directory is missing', () => {
    const tools = {
      exists: (path) => path !== join(REPORTS, 'reach'),
      list: () => ['vitest-core.jsonl'],
    };

    assert.equal(hasMeasuredReach(REPORTS, tools), false);
  });
});

describe('runMapJob', () => {
  it('should clear the old reports, then run every command in the order of the steps', () => {
    const { status, calls } = runWith();

    assert.equal(status, 0);
    assert.deepEqual(
      calls.map((call) => call.command ?? `remove ${call.removed}`),
      [
        'pnpm run build',
        `remove ${REPORTS}`,
        'pnpm --filter "./packages/*" test',
        'pnpm --filter "./apps/*" test',
        'pnpm run build:map',
        'pnpm --filter @maronn-openid-connect/core --filter @maronn-openid-connect/experimental --filter @maronn-openid-connect/google-login run build',
        'pnpm --filter @maronn-openid-connect/map typecheck',
        'pnpm --filter @maronn-openid-connect/map test',
        'pnpm --filter @maronn-openid-connect/map test:e2e',
      ],
    );
  });

  it('should hand each command the variables of its step', () => {
    const { calls } = runWith({ argv: ['--base', 'origin/stacked'] });
    const variablesOf = (command) => calls.find((call) => call.command === command).variables;

    assert.deepEqual(variablesOf('pnpm run build'), {});
    assert.deepEqual(variablesOf('pnpm --filter "./apps/*" test'), {
      MARONN_REACH: '1',
      MARONN_TEST_REPORTS: REPORTS,
    });
    assert.deepEqual(variablesOf('pnpm run build:map'), {
      MAP_BASE: 'origin/stacked',
      MAP_HISTORY_BASE: 'origin/main',
      MAP_TEST_REPORTS: REPORTS,
    });
  });

  it('should take the base from MAP_BASE when no argument names one', () => {
    const { calls } = runWith({ argv: ['--from', 'map', '--to', 'map'], environment: { MAP_BASE: 'origin/stacked' } });

    assert.equal(calls[0].variables.MAP_BASE, 'origin/stacked');
  });

  it('should stop at the command that fails and tell how to go on', () => {
    const { status, calls, lines } = runWith({ failing: 'pnpm run build:map' });

    assert.equal(status, 3);
    assert.equal(calls.at(-1).command, 'pnpm run build:map');
    assert.deepEqual(lines.slice(-2), [
      '\n[map] が落ちました: pnpm run build:map（終了コード 3）',
      '直したら、pnpm run test:map-job --from map で続きから走らせられます。',
    ]);
  });

  it('should tell how to give the E2E of the map a browser when it fails', () => {
    const { status, lines } = runWith({ failing: 'pnpm --filter @maronn-openid-connect/map test:e2e' });

    assert.equal(status, 3);
    assert.match(lines.at(-2), /MAP_E2E_CHROMIUM/);
  });

  it('should keep the reports when it starts after the measurement', () => {
    const { status, calls } = runWith({ argv: ['--from', 'map', '--to', 'map-checks'] });

    assert.equal(status, 0);
    assert.equal(calls.some((call) => call.removed !== undefined), false);
    assert.equal(calls[0].command, 'pnpm run build:map');
    assert.equal(calls.at(-1).command, 'pnpm --filter @maronn-openid-connect/map test');
  });

  it('should refuse to build the map without a measured reach', () => {
    const { error, calls } = runWith({ argv: ['--from', 'map'], measured: false });

    assert.deepEqual(
      error,
      new Error(`${REPORTS} に計った到達がありません。--from measure から走らせて、計ってください。`),
    );
    assert.deepEqual(calls, []);
  });

  it('should refuse a base the clone does not have before it runs anything', () => {
    const { error, calls } = runWith({ argv: ['--base', 'origin/gone'], missing: ['origin/gone'] });

    assert.deepEqual(
      error,
      new Error('比べる先 origin/gone が手元にありません。git fetch origin <ブランチ> で取ってから走らせてください。'),
    );
    assert.deepEqual(calls, []);
  });

  it('should not ask for the base when the map is not built', () => {
    const { status } = runWith({ argv: ['--to', 'measure'], missing: ['origin/main'] });

    assert.equal(status, 0);
  });

  it('should say that the reach of the E2E tests was not measured unless asked', () => {
    const without = runWith();
    const withE2e = runWith({ argv: ['--e2e'] });

    assert.match(without.lines.at(-1), /^OP の E2E の到達は計っていません。/);
    assert.match(withE2e.lines.at(-1), /^\nCI の map ジョブと同じ検査が通りました（build → measure → map → map-checks → map-e2e、比べた先は origin\/main）。$/);
    assert.equal(withE2e.calls.some((call) => call.command === 'pnpm run test:e2e'), true);
  });

  it('should print the usage and run nothing for --help', () => {
    const { status, calls, lines } = runWith({ argv: ['--help'] });

    assert.equal(status, 0);
    assert.deepEqual(calls, []);
    assert.match(lines[0], /^使い方: pnpm run test:map-job /);
  });
});
