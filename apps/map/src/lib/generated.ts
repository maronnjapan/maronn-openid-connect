/**
 * The code the CLI generates, as the page reads it (MapData.generated): the
 * functions the CLI changed or wrote, the generated functions a function of
 * the apps becomes, and how a place of the code is named. Nothing here
 * touches the DOM.
 */
import type { GeneratedEntry, MapData } from '../types';
import { sourceOf } from './trace';

/** The functions of the generated code of a framework the CLI changed or wrote, in the order of the files. Express and Fastify have the source of Hono. */
export function changedFunctions(data: Pick<MapData, 'generated'>, framework: string): GeneratedEntry[] {
  return Object.values(data.generated.functions).filter((entry) => entry.framework === sourceOf(framework) && entry.changedBy !== undefined);
}

/** How many functions the generated code of a framework has. */
export function generatedCount(data: Pick<MapData, 'generated'>, framework: string): number {
  return Object.values(data.generated.functions).filter((entry) => entry.framework === sourceOf(framework)).length;
}

/** What a function of the apps becomes in the generated code: one function for each framework that has it. */
export function generatedFrom(data: Pick<MapData, 'generated'>, id: string): GeneratedEntry[] {
  return Object.values(data.generated.functions).filter((entry) => entry.from === id);
}

/** The functions of the CLI that changed or wrote a generated function, in the order they ran. */
export function changersOf(data: Pick<MapData, 'generated'>, entry: GeneratedEntry): MapData['generated']['cli'][string][] {
  return (entry.changedBy ?? []).flatMap((id) => data.generated.cli[id] ?? []);
}

/** The lines of a place in words: `67 行`, `62–65 行`; undefined for a side without a line. */
export function linesText([first, last]: readonly [number, number]): string | undefined {
  if (last < first) return undefined;
  return first === last ? `${first} 行` : `${first}–${last} 行`;
}

/** The framework of the generated code as the page writes it. */
export function frameworkName(framework: string): string {
  return framework === 'nextjs' ? 'Next.js' : framework.charAt(0).toUpperCase() + framework.slice(1);
}
