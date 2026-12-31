/**
 * The code `maronn-oidc generate` writes and the code of the CLI that writes
 * it, joined to the code of the apps it is made from.
 *
 * Two providers are generated with the features on by default, one of Hono
 * and one of Next.js (Express and Fastify take the same source as Hono). They
 * are never written to disk: the compiler reads them as files of the app they
 * come from, so their imports resolve as in a project of a user. The ids of
 * their functions start with a root of their own, generated-hono and
 * generated-nextjs, so they stand apart from the functions of the apps.
 *
 * The CLI records for every file where it came from and which of its functions
 * changed it (packages/cli/src/generated-file.ts). Here that becomes, for
 * every generated function, the function of the apps it is made from and the
 * functions of the CLI that changed its code. generated-map.ts writes them for
 * the page, chunks.ts for a search.
 */
import { join } from 'node:path';
import { catalogDeclarations, endLine, readRelations, rootModules, startLine, type AnalysisRoot, type MemberDoc, type Project, type StepRange } from '@maronn-openid-connect/code-graph';
import type { Cli, GeneratedFile } from './cli.js';
import type { SourceLinks } from './model.js';
import { readLinks, type AliasCache } from './symbols.js';

/** The root of the functions of the CLI (packages/cli/src). */
export const CLI_ROOT = 'cli';

/** The frameworks whose output is read, with the root of its functions. */
export const GENERATED_ROOTS: Readonly<Record<string, string>> = { hono: 'generated-hono', nextjs: 'generated-nextjs' };

/** A function of the CLI or of a generated provider. */
export interface CodeFunction {
  /** `<root>:<module>#<name>`. */
  id: string;
  name: string;
  root: string;
  module: string;
  /** Its first and its last line. */
  start: number;
  end: number;
  /** The functions and the members of interfaces it calls or hands on, by id, in the order of the code. */
  relations: string[];
}

/** A function of a generated provider. */
export interface GeneratedFunction extends CodeFunction {
  /** The function of the apps it is made from; absent for a function the CLI writes (step-values.ts). */
  source?: string;
  /** The functions of the CLI that changed its code, by id, in the order they ran; empty when it is the code of the apps as it is. */
  changedBy: string[];
  /** The code of the function before the first of them changed it; absent when none did, and for a function the CLI writes. */
  before?: string;
}

export interface GeneratedCode {
  /** The roots of the code: the CLI's and one for each provider, whose directory exists on no disk. */
  roots: AnalysisRoot[];
  /** The text of every file, by id (`<root>:<module>`). */
  texts: Map<string, string>;
  /** The file of the apps each generated file is made from, both by id. */
  sources: Map<string, string>;
  /** The functions of the CLI, by id. */
  cli: Map<string, CodeFunction>;
  /** The functions of the providers, by id. */
  generated: Map<string, GeneratedFunction>;
  /** The members of the interfaces of the providers and of the CLI, with their implementations. */
  members: Map<string, MemberDoc>;
  /** The names of the files of the CLI and of the generated files that hold a function the CLI changed or wrote, with the declarations they go to, by file. */
  links: Map<string, SourceLinks>;
  /** The steps the generated pipelines run, by file. */
  steps: Map<string, StepRange[]>;
}

/**
 * The code of every function at the top level of a module, by name: from the
 * line of its declaration to the brace at the start of a line that closes it
 * (for an overload set, from its first signature). The CLI changes text, and
 * so do these: no version of a file between two changes is compiled.
 */
export function functionTextsOf(source: string, codeMaskOf: Cli['codeMaskOf']): Map<string, string> {
  const mask = codeMaskOf(source);
  const texts = new Map<string, string>();
  const lines = source.split('\n');
  let offset = 0;
  let open: { name: string; from: number } | undefined;
  for (const [index, line] of lines.entries()) {
    const isCode = mask[offset] === 1;
    const name = isCode ? /^(?:export )?(?:async )?function\*? ?([\w$]+)/.exec(line)?.[1] : undefined;
    if (name !== undefined && open?.name !== name) open = { name, from: index };
    if (open !== undefined && isCode && (line === '}' || (name !== undefined && line.endsWith('}')))) {
      texts.set(open.name, lines.slice(open.from, index + 1).join('\n'));
      open = undefined;
    }
    offset += line.length + 1;
  }
  return texts;
}

/** The functions of the CLI that changed the code of each function of a generated file, by the name of the function. */
export function changesOf(file: Pick<GeneratedFile, 'content' | 'changedBy'>, codeMaskOf: Cli['codeMaskOf']): Map<string, string[]> {
  const changes = file.changedBy ?? [];
  const versions = [...changes.map((change) => change.before), file.content].map((text) => functionTextsOf(text, codeMaskOf));
  const changedBy = new Map<string, string[]>();
  for (const name of versions.at(-1)?.keys() ?? []) {
    changedBy.set(name, [...new Set(changes.filter((_change, index) => versions[index]?.get(name) !== versions[index + 1]?.get(name)).map((change) => change.function))]);
  }
  return changedBy;
}

/** Generate the providers and read them with the CLI (see the module comment). */
export function readGenerated(input: { repository: string; roots: readonly AnalysisRoot[]; cli: Cli }): GeneratedCode {
  const { repository, cli } = input;
  // The generated code and the CLI call the packages; the code of the apps they do not import.
  const packages = input.roots.filter((root) => root.library?.name !== undefined);
  const cliRoot: AnalysisRoot = { name: CLI_ROOT, directory: 'packages/cli/src', project: 'packages/cli', exclude: [/(^|\/)__tests__\//, /\.test\.ts$/] };
  const roots: AnalysisRoot[] = [cliRoot];
  const overlay = new Map<string, string>();
  const texts = new Map<string, string>();
  const sources = new Map<string, string>();
  const changedBy = new Map<string, string[]>();
  const changedFiles = new Set<string>();
  /** The functions of each generated file before the CLI changed it, by name. */
  const sourceFunctions = new Map<string, Map<string, string>>();
  const modules = rootModules(repository, [...packages, cliRoot]);
  for (const [framework, name] of Object.entries(GENERATED_ROOTS)) {
    const source = cli.definition.frameworks[framework]?.source;
    const app = input.roots.find((root) => root.name === source);
    if (app === undefined) throw new Error(`extract.json has no source for ${framework}`);
    const root: AnalysisRoot = { name, directory: `${app.project}/.generated`, project: app.project, exclude: [] };
    roots.push(root);
    const files = cli.generate(framework).filter((file) => /\.tsx?$/.test(file.path));
    modules.set(name, files.map((file) => file.path));
    for (const file of files) {
      const id = `${name}:${file.path}`;
      overlay.set(join(repository, root.directory, file.path), file.content);
      texts.set(id, file.content);
      if (file.source !== undefined) {
        sources.set(id, file.source);
        sourceFunctions.set(id, functionTextsOf(file.changedBy?.[0]?.before ?? file.content, cli.codeMaskOf));
      }
      for (const [functionName, functions] of changesOf(file, cli.codeMaskOf)) {
        changedBy.set(`${id}#${functionName}`, functions);
        if (functions.length > 0) changedFiles.add(id);
      }
    }
  }

  const found = new Map<string, Omit<CodeFunction, 'relations'>>();
  const links = new Map<string, SourceLinks>();
  const aliases = new Map<Project, AliasCache>();
  const { relations, members, steps } = readRelations({
    repository,
    roots: [...roots, ...packages],
    modules,
    overlay,
    paragraph: (text) => cli.joinLinesFlat(text.split(/\n\s*\n/, 1)[0]?.split('\n') ?? []),
    onFile(id, file, project) {
      const [root, module] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
      if (root !== CLI_ROOT && !texts.has(id)) return;
      if (root === CLI_ROOT) texts.set(id, file.text);
      if (root === CLI_ROOT || changedFiles.has(id)) {
        const cache = aliases.get(project) ?? new Map();
        aliases.set(project, cache);
        links.set(id, readLinks({ repository, roots: [...roots, ...packages], project, file, fileId: id, isFunction: () => true }, cache));
      }
      for (const [name, declarations] of catalogDeclarations(file)) {
        const [first, last] = [declarations[0], declarations.at(-1)];
        if (first === undefined || last === undefined) continue;
        found.set(`${id}#${name}`, { id: `${id}#${name}`, name, root, module, start: startLine(file, first), end: endLine(file, last) });
      }
    },
  });

  const functions = new Map<string, CodeFunction>();
  const generated = new Map<string, GeneratedFunction>();
  for (const [id, entry] of found) {
    const code: CodeFunction = { ...entry, relations: relations.get(id) ?? [] };
    if (entry.root === CLI_ROOT) {
      functions.set(id, code);
      continue;
    }
    const changes = changedBy.get(id);
    if (changes === undefined) throw new Error(`${id} is not written as the functions of the apps are (a declaration at the start of a line, closed by a brace at the start of a line): what the CLI changed in it cannot be told`);
    const file = `${entry.root}:${entry.module}`;
    const source = sources.get(file);
    const before = sourceFunctions.get(file)?.get(entry.name);
    generated.set(id, { ...code, ...(source === undefined || before === undefined ? {} : { source: `${source}#${entry.name}` }), changedBy: changes, ...(before === undefined || changes.length === 0 ? {} : { before }) });
  }
  // A record that names no function of the CLI would lead nowhere: the function was renamed or moved, and the record was not.
  const unknown = [...new Set([...generated.values()].flatMap((entry) => entry.changedBy))].filter((id) => !functions.has(id));
  if (unknown.length > 0) throw new Error(`The generated files name functions the CLI does not have: ${unknown.join(', ')}`);
  return { roots, texts, sources, cli: functions, generated, members, links, steps };
}
