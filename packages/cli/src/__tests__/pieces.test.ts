import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STEPS_FILE, readStepRanges, stepDigestOf } from '../extract/templates.js';
import type { StepMeta } from '../extract/meta.js';
import { cutAtSteps, functionsWithSteps, inOrder, linesInSteps, stepsOf, textOf, withoutSteps, type StepRange } from '../steps/pieces.js';
import { insertCalls, positionsOf } from '../steps/steps.js';

const SOURCE = `import { load } from './steps/load.js';

export async function answer(request: string) {
  try {
    const params = parse(request);
    if (params === undefined) return refuse();

    const client = load(params);

    if (client.isDenied) {
      return deny(client);
    }

    return respond(client);
  } catch (error) {
    return respondError(error);
  }
}

function helper(): void {}
`;

/** The steps of SOURCE: `deny` runs inside the `if` that ends `load`, and `respond-error` in the catch. */
const RANGES: StepRange[] = [
  { id: 'parse', start: 5, end: 6 },
  { id: 'load', feature: 'par', start: 8, end: 12, steps: [{ id: 'deny', start: 11, end: 11 }] },
  { id: 'respond', start: 14, end: 14 },
  { id: 'respond-error', start: 16, end: 16 },
];

const pieces = () => cutAtSteps(SOURCE, RANGES);
/** The lines from the first of the try to the last of the catch. */
const bodyOf = (text: string) => text.split('\n').slice(4, text.split('\n').indexOf('  }'));

describe('cutAtSteps', () => {
  it('should make the text again from its pieces', () => {
    expect(textOf(pieces())).toBe(SOURCE);
  });

  it('should hold the steps in the order of the code, with their feature and their indentation', () => {
    expect(stepsOf(pieces()).map(({ id, feature, indent }) => [id, feature, indent.length])).toEqual([
      ['parse', undefined, 4],
      ['load', 'par', 4],
      ['deny', undefined, 6],
      ['respond', undefined, 4],
      ['respond-error', undefined, 4],
    ]);
  });

  it('should tell the lines of the steps from the others', () => {
    const inside = linesInSteps(pieces());

    expect(inside.flatMap((inStep, index) => (inStep ? [index + 1] : []))).toEqual([5, 6, 8, 9, 10, 11, 12, 14, 16]);
  });

  it('should name the functions that run a step', () => {
    expect([...functionsWithSteps(pieces())]).toEqual(['answer']);
  });
});

describe('withoutSteps', () => {
  it('should take a step out with the steps inside it and the empty line after it', () => {
    expect(bodyOf(textOf(withoutSteps(pieces(), ({ id }) => id === 'load')))).toEqual([
      '    const params = parse(request);',
      '    if (params === undefined) return refuse();',
      '',
      '    return respond(client);',
      '  } catch (error) {',
      '    return respondError(error);',
    ]);
  });

  it('should take out a step inside another alone', () => {
    expect(textOf(withoutSteps(pieces(), ({ id }) => id === 'deny'))).toBe(SOURCE.replace('      return deny(client);\n', ''));
  });

  // The lines follow what the step before does: a function placed after that step runs after them.
  it('should make the lines in place of a step part of the step before it', () => {
    const left = withoutSteps(pieces(), ({ id }) => id === 'load', () => ['    const client = undefined;']);

    expect(stepsOf(left).map(({ id, pieces: own }) => [id, own.length])).toEqual([['parse', 4], ['respond', 1], ['respond-error', 1]]);
    expect(bodyOf(textOf(left)).slice(2, 6)).toEqual(['', '    const client = undefined;', '', '    return respond(client);']);
  });
});

describe('inOrder', () => {
  const ordered = (order: string[]) => bodyOf(textOf(inOrder(pieces(), order)));

  it('should put the steps in the order, with the steps inside them, and leave the one of the catch', () => {
    expect(ordered(['load', 'parse', 'respond', 'respond-error', 'deny'])).toEqual([
      '    const client = load(params);',
      '',
      '    if (client.isDenied) {',
      '      return deny(client);',
      '    }',
      '',
      '    const params = parse(request);',
      '    if (params === undefined) return refuse();',
      '',
      '    return respond(client);',
      '  } catch (error) {',
      '    return respondError(error);',
    ]);
  });

  it('should put a step the order does not list after those it lists', () => {
    expect(ordered(['respond', 'load']).filter((line) => /respond\(|load\(|parse\(/.test(line)).map((line) => line.trim())).toEqual([
      'return respond(client);',
      'const client = load(params);',
      'const params = parse(request);',
    ]);
  });

  it('should leave the text as it is when the steps are in the order', () => {
    expect(textOf(inOrder(pieces(), ['parse', 'load', 'deny', 'respond', 'respond-error']))).toBe(SOURCE);
  });
});

describe('the place of a call', () => {
  const step = (id: string, kind: StepMeta['kind'] = 'resolve') => ({ id, endpoint: 'demo', kind, label: id }) as unknown as StepMeta;
  const called = (source: string, ranges: StepRange[], id: string) => {
    const cut = cutAtSteps(source, ranges);
    const positions = positionsOf(cut, [step('check'), step('deny', 'respond')], [{ name: 'user', type: 'string', meaning: '', read: 'user.subject' }]);
    return textOf(insertCalls(cut, { path: '/demo', positions }, 'response', (position) => position === id)).split('\n');
  };

  // The functions after the check run for a request that is denied too.
  it('should come before a statement at the end that runs another step and reads nothing of this one', () => {
    const source = "function demo(action: string) {\n  const failure = check(action);\n  if (failure) return failure;\n\n  if (action === 'deny') {\n    return deny();\n  }\n}\n";

    expect(called(source, [{ id: 'check', start: 2, end: 7, steps: [{ id: 'deny', start: 6, end: 6 }] }], 'check')).toEqual([
      'function demo(action: string) {',
      '  const results: StepResults = {};',
      '  const failure = check(action);',
      '  if (failure) return failure;',
      '',
      "  const afterCheck = await runSteps(steps['/demo']?.['check'], {}, results);",
      '  if (afterCheck) return afterCheck;',
      '',
      "  if (action === 'deny') {",
      '    return deny();',
      '  }',
      '}',
      '',
    ]);
  });

  it('should come after such a statement when it reads what the step gave', () => {
    const source = "function demo(action: string) {\n  const user = check(action);\n  if (user.kind === 'failed') {\n    return deny();\n  }\n}\n";

    expect(called(source, [{ id: 'check', start: 2, end: 5, steps: [{ id: 'deny', start: 4, end: 4 }] }], 'check').slice(5)).toEqual([
      '  }',
      '',
      "  const afterCheck = await runSteps(steps['/demo']?.['check'], { 'user': user.subject }, results);",
      '  if (afterCheck) return afterCheck;',
      '}',
      '',
    ]);
  });
});

describe('readStepRanges', () => {
  const STEP = "export const meta = step({ id: 'check', function: 'check', label: 'Check' });";
  const FILES = new Map([['demo/pipeline.ts', `import { check } from './steps/check.js';\n${SOURCE}`], ['demo/steps/check.ts', STEP]]);
  let packageRoot = '';

  beforeEach(() => {
    packageRoot = mkdtempSync(join(tmpdir(), 'maronn-oidc-steps-'));
  });
  afterEach(() => {
    rmSync(packageRoot, { recursive: true, force: true });
  });

  const writeSteps = () => {
    mkdirSync(join(packageRoot, 'templates'));
    const digest = stepDigestOf('demo/pipeline.ts', FILES);
    writeFileSync(join(packageRoot, 'templates', STEPS_FILE), JSON.stringify({ app: { 'demo/pipeline.ts': { digest, steps: RANGES } } }));
  };

  it('should read the steps of each pipeline of the source', () => {
    writeSteps();

    expect(readStepRanges('app', FILES, packageRoot)).toEqual(new Map([['demo/pipeline.ts', RANGES]]));
  });

  // The lines are those of the last build: with another text they would cut it in the wrong places.
  it('should refuse a pipeline that changed after the steps were read', () => {
    writeSteps();

    expect(() => readStepRanges('app', new Map([...FILES, ['demo/pipeline.ts', `\n${FILES.get('demo/pipeline.ts')}`]]), packageRoot)).toThrow('demo/pipeline.ts of app changed after the steps of the pipelines were read: run pnpm run build');
  });

  it('should refuse a step whose id changed after the steps were read, though the text of its pipeline is the same', () => {
    writeSteps();

    expect(() => readStepRanges('app', new Map([...FILES, ['demo/steps/check.ts', STEP.replace("'check'", "'verify'")]]), packageRoot)).toThrow('demo/pipeline.ts of app changed');
  });

  it('should take a step whose code changed, since its place in the pipeline is the same', () => {
    writeSteps();

    expect(readStepRanges('app', new Map([...FILES, ['demo/steps/check.ts', `${STEP}\nexport function check() {}\n`]]), packageRoot)).toEqual(new Map([['demo/pipeline.ts', RANGES]]));
  });

  it('should refuse a pipeline the build has not read', () => {
    writeSteps();

    expect(() => readStepRanges('app', new Map([...FILES, ['other/pipeline.ts', SOURCE]]), packageRoot)).toThrow('other/pipeline.ts of app changed after the steps of the pipelines were read: run pnpm run build');
  });

  it('should ask for the build when nothing was written', () => {
    expect(() => readStepRanges('app', new Map(), packageRoot)).toThrow('The steps of the pipelines are missing: run pnpm run build');
  });
});
