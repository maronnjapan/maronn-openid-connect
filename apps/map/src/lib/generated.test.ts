import { describe, expect, it } from 'vitest';
import type { GeneratedEntry, MapData } from '../types';
import { changedFunctions, changersOf, generatedCount, generatedFrom, linesText } from './generated';

function entry(framework: string, path: string, name: string, extra: Partial<GeneratedEntry> = {}): GeneratedEntry {
  return { id: `generated-${framework}:${path}#${name}`, name, framework, path, key: `${path}#${name}`, start: 1, end: 9, ...extra };
}
const CHANGER = 'cli:generate.ts#transformPipeline';
const entries = [
  entry('hono', 'token.ts', 'token', { from: 'hono:token.ts#token', changedBy: [CHANGER] }),
  entry('hono', 'core/pkce.ts', 'verify', { from: 'core:pkce.ts#verify' }),
  entry('nextjs', 'token.ts', 'token', { from: 'nextjs:token.ts#token', changedBy: [CHANGER] }),
  entry('nextjs', 'core/pkce.ts', 'verify', { from: 'core:pkce.ts#verify' }),
];
const data: Pick<MapData, 'generated'> = {
  generated: { functions: Object.fromEntries(entries.map((found) => [found.id, found])), cli: { [CHANGER]: { id: CHANGER, name: 'transformPipeline', summary: '', source: { file: 'cli:generate.ts', start: 1, end: 2 } } } },
};

describe('the generated code of the map', () => {
  it('should give the functions the CLI changed for a framework, with those of Hono for Express, which has its source', () => {
    expect(changedFunctions(data, 'nextjs').map((found) => found.id)).toEqual(['generated-nextjs:token.ts#token']);
    expect(changedFunctions(data, 'express').map((found) => found.id)).toEqual(['generated-hono:token.ts#token']);
    expect(generatedCount(data, 'express')).toBe(2);
  });

  it('should give what a function becomes in each framework, and the functions of the CLI that changed it', () => {
    expect(generatedFrom(data, 'core:pkce.ts#verify').map((found) => found.framework)).toEqual(['hono', 'nextjs']);
    expect(generatedFrom(data, 'nextjs:token.ts#token').map((found) => found.framework)).toEqual(['nextjs']);
    expect(changersOf(data, entries[0] as GeneratedEntry).map((found) => found.name)).toEqual(['transformPipeline']);
    expect(changersOf(data, entries[1] as GeneratedEntry)).toEqual([]);
  });

  it('should write the lines of a place, and nothing for a side without a line', () => {
    expect([linesText([67, 67]), linesText([62, 65]), linesText([45, 44])]).toEqual(['67 行', '62–65 行', undefined]);
  });
});
