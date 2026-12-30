import { describe, expect, it } from 'vitest';
import type { CodeIndex, FunctionEntry, MapData, SourceDocument } from '../types';
import { codeIndexOf, currentOf, focusOf, frameAt, historyStepOf, linksByLine, locationOf, remember, replace, segmentsOf, startAt, step, usesOf, visit, type HistoryKeyPress } from './links';

/** A function of the catalog at some lines of a file. */
function card(id: string, file: string, start: number, end: number): FunctionEntry {
  return { id, name: id.slice(id.indexOf('#') + 1), package: 'core', module: 'a.ts', line: start, exported: true, kind: 'other', summary: '', calls: [], calledBy: [], sites: [], frame: '', source: { file, start, end } };
}

const map = {
  functions: { 'core:a.ts#outer': card('core:a.ts#outer', 'core:a.ts', 1, 20), 'core:a.ts#inner': card('core:a.ts#inner', 'core:a.ts', 5, 9) },
  bodies: { 'endpoint:token': { id: 'endpoint:token', endpoint: 'token', name: 'POST /token', package: 'hono', module: 'p.ts', line: 1, summary: 'Token', calls: [], sites: [], frame: '' } },
  members: { 'core:b.ts#Store.get': { id: 'core:b.ts#Store.get', type: 'Store', member: 'get', summary: '', package: 'core', module: 'b.ts', line: 4, implementedBy: ['core:a.ts#inner'] } },
  features: [],
  generated: {
    functions: {
      'generated-hono:p.ts#token': { id: 'generated-hono:p.ts#token', name: 'token', framework: 'hono', path: 'p.ts', key: 'p.ts#token', start: 3, end: 8, changedBy: ['cli:generate.ts#change'], file: 'generated-hono:p.ts' },
      'generated-hono:a.ts#inner': { id: 'generated-hono:a.ts#inner', name: 'inner', framework: 'hono', path: 'a.ts', key: 'a.ts#inner', start: 5, end: 9, from: 'core:a.ts#inner' },
    },
    cli: { 'cli:generate.ts#change': { id: 'cli:generate.ts#change', name: 'change', summary: 'Change it.', source: { file: 'cli:generate.ts', start: 1, end: 2 } } },
  },
  sources: { 'core:a.ts': { path: 'packages/core/src/a.ts', url: '' }, 'core:b.ts': { path: 'packages/core/src/b.ts', url: '' } },
} as unknown as MapData;
const data: CodeIndex = codeIndexOf(map);

describe('what following the code needs of the map', () => {
  it('should keep the frames by their lines, the members with their implementations, and the files', () => {
    expect([data.frames['core:a.ts#inner'], data.frames['endpoint:token'], data.members, data.sources]).toEqual([
      { name: 'inner', kind: 'function', source: { file: 'core:a.ts', start: 5, end: 9 } },
      { name: 'POST /token', kind: 'body', summary: 'Token' },
      { 'core:b.ts#Store.get': { type: 'Store', member: 'get', implementedBy: ['core:a.ts#inner'] } },
      map.sources,
    ]);
  });
});

describe('the code of the CLI and the generated code', () => {
  it('should open the functions of the CLI and the generated functions it changed, not those that are the code of the apps', () => {
    expect([data.frames['cli:generate.ts#change'], data.frames['generated-hono:p.ts#token'], data.frames['generated-hono:a.ts#inner']]).toEqual([
      { name: 'change', kind: 'function', summary: 'Change it.', source: { file: 'cli:generate.ts', start: 1, end: 2 } },
      { name: 'token', kind: 'function', source: { file: 'generated-hono:p.ts', start: 3, end: 8 } },
      undefined,
    ]);
  });
});

describe('the names of a line with a link', () => {
  it('should read the links of each line in the order of their columns', () => {
    expect([...linksByLine({ targets: [], refs: [2, 9, 3, 1, 2, 0, 4, 0, 5, 1, 1, 0] })]).toEqual([
      [2, [{ column: 0, length: 4, target: 0 }, { column: 9, length: 3, target: 1 }]],
      [5, [{ column: 1, length: 1, target: 0 }]],
    ]);
  });

  it('should cut the tokens where a name starts and ends, and join the tokens of one name', () => {
    const tokens = [{ content: 'import { double } from ', color: 'a' }, { content: "'", color: 's' }, { content: './b', color: 's' }, { content: "';", color: 's' }];
    const links = [{ column: 9, length: 6, target: 0 }, { column: 23, length: 5, target: 1 }];
    expect(segmentsOf(tokens, links).map((segment) => [segment.link?.target ?? null, segment.pieces.map((piece) => piece.content).join('|')])).toEqual([
      [null, 'import { '],
      [0, 'double'],
      [null, ' } from '],
      [1, "'|./b|'"],
      [null, ';'],
    ]);
  });

  it('should leave out a link that does not fit the line or overlaps the one before', () => {
    const tokens = [{ content: 'abc' }];
    expect(segmentsOf(tokens, [{ column: 0, length: 2, target: 0 }, { column: 1, length: 1, target: 1 }, { column: 2, length: 5, target: 2 }]).map((segment) => segment.link?.target ?? null)).toEqual([0, null]);
  });
});

describe('where a link goes', () => {
  it('should open a function of the catalog as that function, and anything else as its file at the name', () => {
    expect([
      locationOf(data, { file: 'core:a.ts', line: 5, column: 16, name: 'inner', kind: 'function', function: 'core:a.ts#inner' }),
      locationOf(data, { file: 'core:b.ts', line: 3, column: 17, name: 'Store', kind: 'interface' }),
      locationOf(data, { file: 'core:b.ts', line: 1, column: 0, name: 'b.ts', kind: 'module' }),
    ]).toEqual([
      { id: 'core:a.ts#inner', line: 5, column: 16, length: 5 },
      { id: 'core:b.ts', line: 3, column: 17, length: 5 },
      { id: 'core:b.ts', line: 1, column: 0, length: 0 },
    ]);
  });

  it('should name a use by the innermost function around it', () => {
    expect([frameAt(data, 'core:a.ts', 7), frameAt(data, 'core:a.ts', 12), frameAt(data, 'core:b.ts', 2)]).toEqual([{ id: 'core:a.ts#inner', name: 'inner()' }, { id: 'core:a.ts#outer', name: 'outer()' }, undefined]);
  });

  it('should list the uses of a declaration by file and line, opening each in its function', () => {
    const document = { uses: { '3:17': [['core:b.ts', 9, 2], ['core:a.ts', 12, 4], ['core:a.ts', 6, 8]] } } as unknown as SourceDocument;
    expect(usesOf(data, document, 3, 17)).toEqual([
      { location: { id: 'core:a.ts#inner', line: 6, column: 8 }, label: 'inner()', path: 'packages/core/src/a.ts', line: 6 },
      { location: { id: 'core:a.ts#outer', line: 12, column: 4 }, label: 'outer()', path: 'packages/core/src/a.ts', line: 12 },
      { location: { id: 'core:b.ts', line: 9, column: 2 }, label: 'b.ts（関数の外）', path: 'packages/core/src/b.ts', line: 9 },
    ]);
  });
});

describe('the history of the places the reader went to', () => {
  it('should go back and forward, and drop the places ahead when the reader goes somewhere new', () => {
    let history = visit(visit(startAt({ id: 'a' }), { id: 'b' }), { id: 'c' });
    history = step(step(history, -1), -1);
    const atStart = currentOf(history).id;
    const beyond = currentOf(step(history, -1)).id;
    history = visit(step(history, 1), { id: 'd' });
    expect([atStart, beyond, history.entries.map((entry) => entry.id), currentOf(step(history, 1)).id]).toEqual(['a', 'a', ['a', 'b', 'd'], 'd']);
  });

  it('should keep, at the place the reader leaves, the name they followed, so going back shows it and going forward again is possible', () => {
    let history = visit(startAt({ id: 'core:a.ts' }), { id: 'core:a.ts#inner', line: 5, column: 9, length: 5 }, { line: 14, column: 6 });
    history = step(history, -1);
    const back = [currentOf(history), focusOf(currentOf(history)), history.index < history.entries.length - 1];
    history = step(history, 1);
    expect([...back, currentOf(history), focusOf(currentOf(history))]).toEqual([
      { id: 'core:a.ts', from: { line: 14, column: 6 } },
      { line: 14, column: 6 },
      true,
      { id: 'core:a.ts#inner', line: 5, column: 9, length: 5 },
      { line: 5, column: 9, length: 5 },
    ]);
  });

  it('should remember the name asked about without a step, and show nothing in particular at a place opened as it is', () => {
    const history = remember(startAt({ id: 'core:a.ts#outer' }), { line: 3, column: 2 });
    expect([history.entries, focusOf({ id: 'core:a.ts#outer' })]).toEqual([[{ id: 'core:a.ts#outer', from: { line: 3, column: 2 } }], undefined]);
  });

  it('should not add a step for the place the reader is at, and replace the place without one', () => {
    const history = visit(startAt({ id: 'a', line: 3 }), { id: 'a', line: 3 });
    expect([history.entries.length, replace(history, { id: 'a', whole: true }).entries]).toEqual([1, [{ id: 'a', whole: true }]]);
  });
});

describe('the keys that go back and forward', () => {
  /** A key press with the modifiers given held. */
  const press = (key: string, held: Partial<Omit<HistoryKeyPress, 'key'>> = {}): HistoryKeyPress => ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });

  it('should go back and forward with Ctrl + ← / →, ⌘ + ← / → on a Mac, and Alt + ← / →', () => {
    expect([
      historyStepOf(press('ArrowLeft', { ctrlKey: true }), false),
      historyStepOf(press('ArrowRight', { ctrlKey: true }), false),
      historyStepOf(press('ArrowLeft', { metaKey: true }), false),
      historyStepOf(press('ArrowRight', { metaKey: true }), false),
      historyStepOf(press('ArrowLeft', { altKey: true }), false),
      historyStepOf(press('ArrowRight', { altKey: true }), false),
    ]).toEqual([-1, 1, -1, 1, -1, 1]);
  });

  it('should leave Ctrl/⌘ + ← / → to a field the reader types in, where they move the caret, but not Alt + ← / →', () => {
    expect([
      historyStepOf(press('ArrowLeft', { ctrlKey: true }), true),
      historyStepOf(press('ArrowRight', { metaKey: true }), true),
      historyStepOf(press('ArrowLeft', { altKey: true }), true),
    ]).toEqual([undefined, undefined, -1]);
  });

  it('should not step for the arrows alone, with Shift (selecting text), with two modifiers, or for other keys', () => {
    expect([
      historyStepOf(press('ArrowLeft'), false),
      historyStepOf(press('ArrowLeft', { ctrlKey: true, shiftKey: true }), false),
      historyStepOf(press('ArrowRight', { metaKey: true, shiftKey: true }), false),
      historyStepOf(press('ArrowLeft', { ctrlKey: true, altKey: true }), false),
      historyStepOf(press('ArrowLeft', { ctrlKey: true, metaKey: true }), false),
      historyStepOf(press('ArrowUp', { ctrlKey: true }), false),
      historyStepOf(press('p', { metaKey: true }), false),
    ]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  });
});
