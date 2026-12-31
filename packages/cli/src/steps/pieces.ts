/**
 * A pipeline as the steps it runs, instead of one text: the generator leaves
 * a step out, puts the steps in the order of a flow document and calls the
 * functions of steps.config.ts after them on these pieces, and joins them
 * back into the text it writes.
 *
 * Where the steps are is not read here. The build finds them with the
 * TypeScript compiler (packages/code-graph/src/steps.ts) and writes their
 * lines into templates/ (scripts/collect.mjs), because the CLI has no
 * compiler to read them with.
 */

/** The lines of a step in a file, 1-based: from the statement that calls its function to the line before the next step. */
export interface StepRange {
  id: string;
  /** The feature that owns the step; absent for a step of the base. */
  feature?: string;
  start: number;
  end: number;
  /** The steps its statements run inside a block of theirs (the side of an `if`), in order. */
  steps?: readonly StepRange[];
}

/** A line, or a step with its own lines. */
export type Piece = string | StepPiece;

export interface StepPiece {
  id: string;
  feature: string | undefined;
  /** The indentation of its statements. */
  indent: string;
  pieces: readonly Piece[];
}

/** A file cut at its steps. */
export function cutAtSteps(source: string, ranges: readonly StepRange[]): Piece[] {
  const lines = source.split('\n');
  return cut(lines, 0, lines.length, ranges);
}

/** The lines from `first` up to `end` (0-based, without `end`), cut at the steps in them. */
function cut(lines: readonly string[], first: number, end: number, ranges: readonly StepRange[]): Piece[] {
  const pieces: Piece[] = [];
  let next = first;
  for (const range of ranges) {
    const start = range.start - 1;
    pieces.push(...lines.slice(next, start), {
      id: range.id,
      feature: range.feature,
      indent: /^[ \t]*/.exec(lines[start] ?? '')?.[0] ?? '',
      pieces: cut(lines, start, range.end, range.steps ?? []),
    });
    next = range.end;
  }
  pieces.push(...lines.slice(next, end));
  return pieces;
}

export function isStep(piece: Piece | undefined): piece is StepPiece {
  return typeof piece === 'object';
}

/** Whether a piece is an empty line. */
export function isBlank(piece: Piece | undefined): boolean {
  return typeof piece === 'string' && piece.trim() === '';
}

/** The lines of the pieces, those of the steps too. */
export function linesOf(pieces: readonly Piece[]): string[] {
  return pieces.flatMap((piece) => (isStep(piece) ? linesOf(piece.pieces) : [piece]));
}

/** The text the pieces make. */
export function textOf(pieces: readonly Piece[]): string {
  return linesOf(pieces).join('\n');
}

/** Every step of the pieces, those inside another step too, in the order of the code. */
export function stepsOf(pieces: readonly Piece[]): StepPiece[] {
  return pieces.flatMap((piece) => (isStep(piece) ? [piece, ...stepsOf(piece.pieces)] : []));
}

/** The line that starts a function at the top level of a file. */
export const FUNCTION_LINE = /^(?:export )?(?:async )?function ([\w$]+)/;

/** The names of the functions that run a step. */
export function functionsWithSteps(pieces: readonly Piece[]): Set<string> {
  const names = new Set<string>();
  let name: string | undefined;
  for (const piece of pieces) {
    if (isStep(piece)) {
      if (name !== undefined) names.add(name);
    } else {
      name = FUNCTION_LINE.exec(piece)?.[1] ?? name;
    }
  }
  return names;
}

/** For each line of the text the pieces make, whether a step holds it. */
export function linesInSteps(pieces: readonly Piece[], inside = false): boolean[] {
  return pieces.flatMap((piece) => (isStep(piece) ? linesInSteps(piece.pieces, true) : [inside]));
}

/**
 * The pieces without the steps isRemoved picks. The lines `inPlaceOf` gives
 * for one stand where it was, as part of the step before it (they follow what
 * that step does); a step without any takes the empty line after it along, so
 * the steps around it stay one empty line apart.
 */
export function withoutSteps(
  pieces: readonly Piece[],
  isRemoved: (step: StepPiece) => boolean,
  inPlaceOf: (step: StepPiece) => readonly string[] = () => [],
): Piece[] {
  const kept: Piece[] = [];
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index] as Piece;
    if (!isStep(piece)) {
      kept.push(piece);
    } else if (!isRemoved(piece)) {
      kept.push({ ...piece, pieces: withoutSteps(piece.pieces, isRemoved, inPlaceOf) });
    } else {
      const lines = inPlaceOf(piece);
      if (lines.length === 0) {
        if (isBlank(pieces[index + 1])) index += 1;
        continue;
      }
      let at = kept.length - 1;
      while (isBlank(kept[at])) at -= 1;
      const before = kept[at];
      if (isStep(before)) kept.splice(at, kept.length - at, { ...before, pieces: [...before.pieces, ...kept.slice(at + 1), ...lines] });
      else kept.push(...lines);
    }
  }
  return kept;
}

/**
 * The pieces with their steps in the order of `order`, an empty line apart. Only
 * the steps in a row move, with nothing but empty lines between them: the one
 * that answers an error in the `catch` and those inside another step stay
 * where they are. A step `order` does not list goes after those it does.
 */
export function inOrder(pieces: readonly Piece[], order: readonly string[]): Piece[] {
  const rank = (step: StepPiece) => (order.includes(step.id) ? order.indexOf(step.id) : order.length);
  const ordered: Piece[] = [];
  let index = 0;
  while (index < pieces.length) {
    const row: StepPiece[] = [];
    let end = index;
    for (let next = index; next < pieces.length; next += 1) {
      const piece = pieces[next] as Piece;
      if (isStep(piece)) {
        row.push(piece);
        end = next + 1;
      } else if (!isBlank(piece) || row.length === 0) {
        break;
      }
    }
    if (row.length === 0) {
      ordered.push(pieces[index] as Piece);
      index += 1;
      continue;
    }
    const sorted = [...row].sort((a, b) => rank(a) - rank(b));
    ordered.push(...(sorted.every((step, at) => step === row[at]) ? pieces.slice(index, end) : sorted.flatMap((step, at) => (at === 0 ? [step] : ['', step]))));
    index = end;
  }
  return ordered;
}
