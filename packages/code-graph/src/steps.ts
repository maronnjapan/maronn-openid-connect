/**
 * The steps a pipeline runs, read from its code: nothing is written in the
 * pipeline to mark them.
 *
 * A step is a function of a file under steps/, which describes it with
 * `step({ id, function, label, spec, ... })`. In a list of statements, a step
 * starts at the statement that calls its function and ends before the next
 * statement that calls the function of a step, so what the pipeline does with
 * the result (`if (error) return error;`) is part of it. A step an `if` or a
 * `catch` calls has a range of its own inside.
 *
 * The CLI cuts the pipelines at these ranges to leave a step out, to order
 * the steps and to call a function after one (packages/cli/scripts/collect.mjs
 * writes them for it); the map draws a box for each (packages/map-analysis),
 * and the lint of the import boundaries checks what each uses.
 */
import { posix } from 'node:path';
import { any, endLine, is, lineAt, nameOf, startLine, stringOf, unwrap, walk } from './ast.js';
import { SyntaxKind, getLeadingCommentRanges, type Node, type SourceFile } from './ts.js';

/** What a file under steps/ says of its step. */
export interface StepDescription {
  id: string;
  /** The name of the function that runs it. */
  function: string;
  label: string;
  spec?: string;
  /** The values it gives the steps after it. */
  produces: string[];
}

/** A step as a pipeline runs it. */
export interface PipelineStep extends Omit<StepDescription, 'function'> {
  /** The feature it is of, when that is not the feature of the pipeline: the directory of its file (`features/<feature>/`). */
  feature?: string;
}

/** The lines of a step in a pipeline, 1-based: from the statement that calls its function, with the comments right above it, to the last statement before the next step. */
export interface StepRange {
  id: string;
  feature?: string;
  start: number;
  end: number;
  /** The steps its statements run in a block of their own (the side of an `if`), in order. */
  steps?: StepRange[];
}

/** What keeps a pipeline from being cut at its steps. */
export interface StepProblem {
  /** The 1-based line of the statement. */
  line: number;
  rule: 'statement-runs-two-steps' | 'step-shares-its-line' | 'step-declares-unproduced';
  /** The ids of the steps it runs. */
  steps: string[];
  /** The value the step declares for the code after it, and does not say it gives. */
  value?: string;
}

/** Some statements in a row: those of a step, or the ones before the first step. */
export interface StatementGroup {
  step?: PipelineStep;
  statements: Node[];
}

/** Whether a module holds the steps of an endpoint: its pipeline, or the page of a screen (pages.ts in Next.js), which runs the steps of a screen without a pipeline. */
export function holdsSteps(module: string): boolean {
  return /(^|\/)pipeline\.ts$/.test(module) || /(^|\/)endpoints\/[^/]+\/pages?\.tsx?$/.test(module);
}

/** The feature whose directory a module is in. */
function featureOf(module: string): string | undefined {
  return /(?:^|\/)features\/([a-z0-9-]+)\//.exec(module)?.[1];
}

/** The step a file describes with `step({...})`; undefined for a file that describes none. */
export function readStep(file: SourceFile): StepDescription | undefined {
  let found: StepDescription | undefined;
  for (const statement of file.statements as readonly Node[]) {
    if (!is(statement, SyntaxKind.VariableStatement)) continue;
    for (const declaration of any(statement['declarationList'] as Node)['declarations'] as Node[]) {
      const initializer = any(declaration)['initializer'] as Node | undefined;
      const call = initializer === undefined ? undefined : unwrap(initializer);
      if (!is(call, SyntaxKind.CallExpression) || nameOf(call['expression'] as Node) !== 'step') continue;
      const literal = (call['arguments'] as Node[])[0];
      if (!is(literal, SyntaxKind.ObjectLiteralExpression)) continue;
      const values = new Map((literal['properties'] as Node[]).map((property) => [nameOf(any(property)['name']), any(property)['initializer'] as Node | undefined]));
      const texts = new Map([...values].map(([key, value]) => [key, stringOf(value)]));
      const given = values.get('produces');
      const produces = (is(given, SyntaxKind.ArrayLiteralExpression) ? (given['elements'] as Node[]) : []).flatMap((element) => stringOf(element) ?? []);
      const [id, name, label, spec] = ['id', 'function', 'label', 'spec'].map((key) => texts.get(key));
      if (id === undefined || name === undefined) continue;
      found = { id, function: name, label: label ?? id, ...(spec === undefined ? {} : { spec }), produces };
    }
  }
  return found;
}

/**
 * The steps a pipeline can run, by the local name of their functions: those
 * it imports from the files under steps/ that describe them. A step of a
 * feature that runs the function of another endpoint exports it again from
 * its own file, so the import tells which of the two steps it is.
 *
 * @param fileOf a file of the same root by its module; undefined when there is none
 */
export function importedSteps(file: SourceFile, module: string, fileOf: (module: string) => SourceFile | undefined): Map<string, PipelineStep> {
  const steps = new Map<string, PipelineStep>();
  for (const statement of file.statements as readonly Node[]) {
    if (!is(statement, SyntaxKind.ImportDeclaration)) continue;
    const specifier = stringOf(statement['moduleSpecifier'] as Node);
    const bindings = any((statement['importClause'] as Node | undefined) ?? statement)['namedBindings'] as Node | undefined;
    if (specifier?.startsWith('.') !== true || !is(bindings, SyntaxKind.NamedImports)) continue;
    const path = posix.join(posix.dirname(module), specifier).replace(/\.js$/, '.ts');
    if (!/(^|\/)steps\/[^/]+$/.test(path)) continue;
    const target = [path, `${path}.ts`].find((candidate) => fileOf(candidate) !== undefined);
    const description = target === undefined ? undefined : readStep(fileOf(target) as SourceFile);
    if (target === undefined || description === undefined) continue;
    const { function: name, ...step } = description;
    const feature = featureOf(target);
    for (const element of bindings['elements'] as Node[]) {
      const local = nameOf(any(element)['name']);
      const imported = nameOf(any(element)['propertyName'] as Node | undefined) ?? local;
      if (local === undefined || imported !== name) continue;
      steps.set(local, feature === undefined || feature === featureOf(module) ? step : { ...step, feature });
    }
  }
  return steps;
}

/** Whether a node is a statement (a declaration of a function or a class too). */
function isStatement(node: Node): boolean {
  return (
    (node.kind >= SyntaxKind.Block && node.kind <= SyntaxKind.LastStatement) ||
    is(node, SyntaxKind.FunctionDeclaration) ||
    is(node, SyntaxKind.ClassDeclaration)
  );
}

/** The steps whose functions a statement calls itself, in the order of the code: a call in a statement inside it is of that one. */
export function stepsCalledBy(statement: Node, steps: ReadonlyMap<string, PipelineStep>): PipelineStep[] {
  const called: PipelineStep[] = [];
  walk(statement, (node) => {
    if (node !== statement && isStatement(node)) return false;
    const step = is(node, SyntaxKind.CallExpression) ? steps.get(nameOf(unwrap(node['expression'] as Node)) ?? '') : undefined;
    if (step !== undefined) called.push(step);
    return true;
  });
  return called;
}

/** A list of statements cut into the steps it runs (see the module comment). */
export function stepGroups(statements: readonly Node[], steps: ReadonlyMap<string, PipelineStep>): StatementGroup[] {
  const groups: StatementGroup[] = [];
  for (const statement of statements) {
    const [step] = stepsCalledBy(statement, steps);
    const open = groups[groups.length - 1];
    if (step !== undefined) groups.push({ step, statements: [statement] });
    else if (open !== undefined) open.statements.push(statement);
    else groups.push({ statements: [statement] });
  }
  return groups;
}

/** The ranges of the steps in the statements below a node, whatever holds them. */
function rangesBelow(file: SourceFile, node: Node, steps: ReadonlyMap<string, PipelineStep>): StepRange[] {
  const ranges: StepRange[] = [];
  node.forEachChild((child) => {
    // The one statement of an `if` or a loop without braces is a list of its own; that of a block, a file or a case is cut as a whole.
    ranges.push(...(isStatement(child) && !is(child, SyntaxKind.Block) ? rangesOf(file, [child], steps) : rangesIn(file, child, steps)));
    return undefined;
  });
  return ranges;
}

/** The ranges of the steps in a node: in its list of statements, when it has one, or below it. */
function rangesIn(file: SourceFile, node: Node, steps: ReadonlyMap<string, PipelineStep>): StepRange[] {
  const statements = any(node)['statements'] as readonly Node[] | undefined;
  return statements === undefined ? rangesBelow(file, node, steps) : rangesOf(file, statements, steps);
}

/** The first line of a statement, with the comments right above it (`// @ts-expect-error`): they say something of the statement, and go where it goes. */
function firstLine(file: SourceFile, statement: Node): number {
  let line = startLine(file, statement);
  for (const comment of [...(getLeadingCommentRanges(file.text, statement.pos) ?? [])].reverse()) {
    if (lineAt(file, comment.end) < line - 1) break;
    line = lineAt(file, comment.pos);
  }
  return line;
}

function rangesOf(file: SourceFile, statements: readonly Node[], steps: ReadonlyMap<string, PipelineStep>): StepRange[] {
  return stepGroups(statements, steps).flatMap(({ step, statements: own }) => {
    const inside = own.flatMap((statement) => (is(statement, SyntaxKind.Block) ? rangesIn(file, statement, steps) : rangesBelow(file, statement, steps)));
    if (step === undefined) return inside;
    return [{
      id: step.id,
      ...(step.feature === undefined ? {} : { feature: step.feature }),
      start: firstLine(file, own[0] as Node),
      end: endLine(file, own[own.length - 1] as Node),
      ...(inside.length === 0 ? {} : { steps: inside }),
    }];
  });
}

/** The steps a file runs, with their lines, in the order of the code. */
export function stepRanges(file: SourceFile, steps: ReadonlyMap<string, PipelineStep>): StepRange[] {
  return steps.size === 0 ? [] : rangesIn(file, file, steps);
}

/** The lists of statements a file is cut in: those of each block, case and file, and each statement an `if` or a loop runs without braces. */
function statementLists(file: SourceFile): Array<readonly Node[]> {
  const lists: Array<readonly Node[]> = [];
  walk(file, (node) => {
    const statements = any(node)['statements'] as readonly Node[] | undefined;
    if (statements !== undefined) lists.push(statements);
    else if (isStatement(node) && any(node.parent)['statements'] === undefined) lists.push([node]);
    return true;
  });
  return lists;
}

/** The names a statement declares in its list. */
function declaredNames(statement: Node): string[] {
  if (!is(statement, SyntaxKind.VariableStatement)) return [];
  const names = (binding: Node): string[] => {
    const elements = any(binding)['elements'] as readonly Node[] | undefined;
    if (elements === undefined) return [nameOf(binding) ?? ''];
    return elements.flatMap((element) => (any(element)['name'] === undefined ? [] : names(any(element)['name'] as Node)));
  };
  return (any(statement['declarationList'] as Node)['declarations'] as Node[]).flatMap((declaration) => names(any(declaration)['name'] as Node));
}

/** The names some statements read or assign: every identifier but the name of a property. */
function namesIn(statements: readonly Node[]): Set<string> {
  const found = new Set<string>();
  for (const statement of statements) {
    walk(statement, (node) => {
      const parent = any(node.parent);
      const property = (is(parent, SyntaxKind.PropertyAccessExpression) || is(parent, SyntaxKind.PropertyAssignment)) && parent['name'] === node;
      if (is(node, SyntaxKind.Identifier) && !property) found.add(nameOf(node) as string);
      return true;
    });
  }
  return found;
}

/**
 * The statements the ranges of the steps cannot tell apart, in the order of
 * the code. The CLI removes and moves whole lines, a step at a time, so each
 * step needs a statement of its own, and lines of its own. A value a step
 * declares and the code after it reads has to be in its `produces`: the CLI
 * gives the values of a step it leaves out as `undefined`, and only those.
 */
export function stepProblems(file: SourceFile, steps: ReadonlyMap<string, PipelineStep>): StepProblem[] {
  const problems: StepProblem[] = [];
  if (steps.size === 0) return problems;
  const lineStart = (offset: number) => file.text.lastIndexOf('\n', offset - 1) + 1;
  const restOfLine = (offset: number) => /^[^\n]*/.exec(file.text.slice(offset))?.[0] ?? '';
  for (const list of statementLists(file)) {
    const groups = stepGroups(list, steps);
    for (const [position, { step, statements }] of groups.entries()) {
      if (step === undefined) continue;
      const [first, last] = [statements[0] as Node, statements[statements.length - 1] as Node];
      const called = stepsCalledBy(first, steps).map(({ id }) => id);
      const start = first.getStart(file);
      if (called.length > 1) problems.push({ line: lineAt(file, start), rule: 'statement-runs-two-steps', steps: called });
      if (file.text.slice(lineStart(start), start).trim() !== '' || !/^\s*(\/\/.*)?$/.test(restOfLine(last.end))) {
        problems.push({ line: lineAt(file, start), rule: 'step-shares-its-line', steps: [step.id] });
      }
      const after = namesIn(groups.slice(position + 1).flatMap((group) => group.statements));
      for (const statement of statements) {
        for (const value of declaredNames(statement)) {
          if (after.has(value) && !step.produces.includes(value)) problems.push({ line: startLine(file, statement), rule: 'step-declares-unproduced', steps: [step.id], value });
        }
      }
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}
