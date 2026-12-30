/** The steps of a small pipeline written in a test, whose lines the build would read with the compiler (scripts/collect.mjs). */
import type { StepRange } from '../steps/pieces.js';

/** A step: its id, the code its first statement starts with, and the feature that owns it. */
export type WrittenStep = readonly [id: string, code: string, feature?: string];

/**
 * The lines of the steps in a source whose steps stand one after the other:
 * each from the line that starts with its code to the last one before the
 * next step, or before the code leaves its indentation.
 */
export function rangesOf(source: string, steps: readonly WrittenStep[]): StepRange[] {
  const lines = source.split('\n');
  let from = 0;
  const starts = steps.map(([id, code]) => {
    const start = lines.findIndex((line, index) => index >= from && line.trimStart().startsWith(code));
    if (start === -1) throw new Error(`No line starts with the code of ${id}: ${code}`);
    from = start + 1;
    return start;
  });
  return steps.map(([id, , feature], position) => {
    const start = starts[position] as number;
    const indent = (lines[start] ?? '').length - (lines[start] ?? '').trimStart().length;
    let end = start;
    for (let index = start + 1; index < (starts[position + 1] ?? lines.length); index += 1) {
      const line = lines[index] ?? '';
      if (line.trim() === '') continue;
      if (line.length - line.trimStart().length < indent) break;
      end = index;
    }
    return { id, ...(feature === undefined ? {} : { feature }), start: start + 1, end: end + 1 };
  });
}
