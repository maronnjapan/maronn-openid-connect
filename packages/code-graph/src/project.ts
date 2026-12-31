/**
 * The relations of the code of some roots, read in one go: every file of the
 * roots compiled together (graph.ts reads each), joined into what every
 * function calls and every member with the places that implement it, and the
 * steps of the pipelines (steps.ts).
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { catalogDeclarations, implementationsByMember, readFileGraph, type FileImplementation } from './graph.js';
import type { MemberDoc } from './model.js';
import { Resolver, type ResolverOptions } from './resolve.js';
import { moduleOf, overlayConfigs, overlayOf, pathOf, type AnalysisRoot, type RootPlace } from './roots.js';
import { holdsSteps, importedSteps, readStep, stepProblems, stepRanges, type StepProblem, type StepRange } from './steps.js';
import { Compiler, type Overlay, type Project, type SourceFile } from './ts.js';

/**
 * The modules of the roots, by root, sorted: every source file under their
 * directories the catalog reads, with those that hold only registrations or
 * startup values. A root the working tree no longer has (one a change moved,
 * as core from packages/core/src) has only the modules given.
 *
 * @param given modules to add to them (the files only a revision has)
 * @param overlay the files of a revision over the working tree: one it does not have is left out
 */
export function rootModules(repository: string, roots: readonly RootPlace[], given: ReadonlyMap<string, readonly string[]> = new Map(), overlay?: Overlay): Map<string, string[]> {
  const found = new Map<string, Set<string>>([...given].map(([root, modules]) => [root, new Set(modules)]));
  const visit = (directory: string) => {
    for (const entry of readdirSync(join(repository, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) {
        if (overlay?.get(join(repository, path)) === null) continue;
        const module = moduleOf(roots, path);
        if (module === undefined) continue;
        const set = found.get(module.root) ?? new Set<string>();
        set.add(module.module);
        found.set(module.root, set);
      }
    }
  };
  for (const root of roots) if (existsSync(join(repository, root.directory))) visit(root.directory);
  return new Map([...found].map(([root, modules]) => [root, [...modules].sort()]));
}

export interface RelationsInput extends Pick<ResolverOptions, 'paragraph' | 'docOf'> {
  repository: string;
  roots: readonly AnalysisRoot[];
  /** The modules to read, by root (default: every file of the roots). */
  modules?: ReadonlyMap<string, readonly string[]>;
  /** Files whose text differs from the one on disk (absolute path → text). */
  overlay?: Overlay;
  /** Called with every file read and the project it is compiled in, while the compiler runs. */
  onFile?(fileId: string, file: SourceFile, project: Project): void;
}

export interface CodeRelations {
  /** The id of a function → the functions and the members it calls or hands on, in the order of the code. */
  relations: Map<string, string[]>;
  /** Every member a function or an implementation calls, or an object literal implements, by id, with its implementations. */
  members: Map<string, MemberDoc>;
  /** The steps of every pipeline and page that runs some, by file (`<root>:<module>`). */
  steps: Map<string, StepRange[]>;
  /** The function of a step whose file exports it from another one, by the name the step gives it (`<root>:<the file of the step>#<function>`) → the id of the function. */
  stepFunctions: Map<string, string>;
}

/** Read the relations of the files of some roots (see the module comment). */
export function readRelations(input: RelationsInput): CodeRelations {
  const { repository, roots, overlay } = input;
  const modules = input.modules ?? rootModules(repository, roots, new Map(), overlay);
  const compiler = new Compiler(repository, overlayConfigs(repository, roots, modules), overlay);
  try {
    // The functions are known before the first call is resolved, so an id names a declaration the catalog reads.
    const files: Array<{ id: string; root: AnalysisRoot; module: string; file: SourceFile }> = [];
    const functions = new Set<string>();
    for (const root of roots) {
      const project = compiler.project(overlayOf(repository, root));
      for (const module of modules.get(root.name) ?? []) {
        const file = project.program.getSourceFile(join(repository, pathOf(roots, root.name, module)));
        if (file === undefined) throw new Error(`The compiler has no source for ${root.name}:${module}`);
        const id = `${root.name}:${module}`;
        files.push({ id, root, module, file });
        for (const name of catalogDeclarations(file).keys()) functions.add(`${id}#${name}`);
        input.onFile?.(id, file, project);
      }
    }
    const resolvers = new Map<string, Resolver>();
    const relations = new Map<string, string[]>();
    const implementations: FileImplementation[] = [];
    const stepFunctions = new Map<string, string>();
    for (const { id, root, file } of files) {
      const resolver = resolvers.get(root.project) ?? new Resolver(compiler.project(overlayOf(repository, root)), {
        repository,
        roots,
        isFunction: (target) => functions.has(target),
        paragraph: input.paragraph,
        ...(input.docOf === undefined ? {} : { docOf: input.docOf }),
      });
      resolvers.set(root.project, resolver);
      const graph = readFileGraph(file, id, resolver.resolve([file]));
      for (const [name, targets] of graph.relations) relations.set(name, targets);
      implementations.push(...graph.implementations);
      const step = readStep(file);
      const declared = step === undefined ? undefined : resolver.reexports(file).get(step.function);
      if (step !== undefined && declared !== undefined) stepFunctions.set(`${id}#${step.function}`, declared);
    }
    const members = new Map<string, MemberDoc>();
    for (const resolver of resolvers.values()) for (const [id, member] of resolver.members) if (!members.has(id)) members.set(id, member);
    for (const [id, places] of implementationsByMember(implementations, [...resolvers.values()].map((resolver) => resolver.handed))) {
      const member = members.get(id);
      if (member !== undefined) members.set(id, { ...member, implementations: places });
    }
    const byId = new Map(files.map(({ id, file }) => [id, file]));
    const steps = new Map<string, StepRange[]>();
    for (const { id, root, module, file } of files) {
      if (!holdsSteps(module)) continue;
      const ranges = stepRanges(file, importedSteps(file, module, (target) => byId.get(`${root.name}:${target}`)));
      if (ranges.length > 0) steps.set(id, ranges);
    }
    return { relations, members, steps, stepFunctions };
  } finally {
    compiler.close();
  }
}

/** The steps of a file, with the statements that keep it from being cut at them. */
export interface FileSteps {
  steps: StepRange[];
  problems: StepProblem[];
}

/**
 * The steps of the pipelines and the pages alone, by the path of the file
 * from the root of the repository: what the lint of the import boundaries
 * checks, with no call resolved.
 */
export function readSteps(repository: string, roots: readonly AnalysisRoot[]): Map<string, FileSteps> {
  const modules = new Map([...rootModules(repository, roots)].map(([root, all]) => [root, all.filter(holdsSteps)]));
  const compiler = new Compiler(repository, overlayConfigs(repository, roots, modules));
  try {
    const found = new Map<string, FileSteps>();
    for (const root of roots) {
      for (const module of modules.get(root.name) ?? []) {
        const { program } = compiler.project(overlayOf(repository, root));
        const fileOf = (target: string) => program.getSourceFile(join(repository, pathOf(roots, root.name, target)));
        const file = fileOf(module);
        if (file === undefined) throw new Error(`The compiler has no source for ${root.name}:${module}`);
        const steps = importedSteps(file, module, fileOf);
        found.set(pathOf(roots, root.name, module), { steps: stepRanges(file, steps), problems: stepProblems(file, steps) });
      }
    }
    return found;
  } finally {
    compiler.close();
  }
}
