/**
 * The TypeScript compiler the analysis reads the code with: the API of
 * TypeScript 7 (`typescript/sync`), which runs the native compiler
 * in a child process and answers over a pipe, and its syntax tree
 * (`typescript/ast`).
 *
 * The API still changes between minor versions, so everything the analysis
 * takes from it goes through this module: the rest of the package sees the
 * syntax tree and a handful of questions (the symbol a name refers to, the
 * type of an expression, the members of a type).
 */
import { readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { serverFS, type FileSystemCallbacks } from 'typescript/fs';
import { API, SignatureKind, SymbolFlags, type Checker, type Project, type Symbol as TsSymbol, type Type as TsType } from 'typescript/sync';
import { LanguageVariant, SyntaxKind, createScanner, getLeadingCommentRanges, type Node, type SourceFile } from 'typescript/ast';

export { LanguageVariant, SyntaxKind, SignatureKind, SymbolFlags, createScanner, getLeadingCommentRanges };
export type { Checker, Node, Project, SourceFile, TsSymbol, TsType };

/**
 * The files of a revision that differ from the working tree: path (absolute)
 * → its text in the revision, or null when the revision does not have it.
 */
export type Overlay = ReadonlyMap<string, string | null>;

/**
 * The virtual files the API reads before the disk: the tsconfig overlays and, for a revision, the files of that revision.
 * Every callback answers `serverFS.useOS` for a path the overlay does not touch, so the compiler reads it from the disk.
 */
function fileSystem(virtual: ReadonlyMap<string, string>, overlay: Overlay | undefined): FileSystemCallbacks {
  /** The directories the overlay adds files to or removes them from, with the names it changes. */
  const directories = new Map<string, { add: Set<string>; remove: Set<string> }>();
  const touch = (path: string, present: boolean) => {
    const directory = dirname(path);
    const entry = directories.get(directory) ?? { add: new Set<string>(), remove: new Set<string>() };
    const name = path.slice(directory.length + 1);
    if (present) entry.add.add(name);
    else entry.remove.add(name);
    directories.set(directory, entry);
  };
  for (const path of virtual.keys()) touch(path, true);
  for (const [path, text] of overlay ?? []) touch(path, text !== null);
  return {
    readFile: (name: string) => {
      const own = virtual.get(name);
      if (own !== undefined) return own;
      if (overlay?.has(name) === true) return overlay.get(name) ?? undefined;
      return serverFS.useOS;
    },
    fileExists: (name: string) => {
      if (virtual.has(name)) return true;
      if (overlay?.has(name) === true) return overlay.get(name) !== null;
      return serverFS.useOS;
    },
    getAccessibleEntries: (name: string) => {
      const change = directories.get(name);
      if (change === undefined) return serverFS.useOS;
      let files: string[] = [];
      let subdirectories: string[] = [];
      const symlinks: string[] = [];
      try {
        for (const entry of readdirSync(name, { withFileTypes: true })) {
          if (entry.isDirectory()) subdirectories.push(entry.name);
          else if (entry.isFile()) files.push(entry.name);
          else if (entry.isSymbolicLink()) {
            const stat = statSync(join(name, entry.name), { throwIfNoEntry: false });
            if (stat?.isDirectory() === true) subdirectories.push(entry.name);
            else if (stat?.isFile() === true) files.push(entry.name);
            else continue;
            symlinks.push(entry.name);
          }
        }
      } catch {
        // A directory only the revision has.
      }
      files = files.filter((file) => !change.remove.has(file));
      for (const file of change.add) if (!files.includes(file)) files.push(file);
      subdirectories = [...new Set(subdirectories)];
      return { files, directories: subdirectories, symlinks: symlinks.filter((link) => files.includes(link) || subdirectories.includes(link)) };
    },
    directoryExists: (name: string) => (directories.has(name) ? true : serverFS.useOS),
    realpath: serverFS.useOS,
    stat: serverFS.useOS,
    writeFile: serverFS.useOS,
    removeFile: serverFS.useOS,
  };
}

/** A running compiler with some projects open: the working tree, or a revision laid over it. */
export class Compiler {
  private readonly api: API;
  private readonly projects = new Map<string, Project>();

  /**
   * @param repository the root of the repository (the working directory of the compiler)
   * @param configs the tsconfig files to open: path → text (each a virtual file over the disk)
   * @param overlay the files of a revision that differ from the working tree
   */
  constructor(repository: string, configs: ReadonlyMap<string, string>, overlay?: Overlay) {
    this.api = new API({ cwd: repository, fs: fileSystem(configs, overlay) });
    const snapshot = this.api.createSnapshot({ openProjects: [...configs.keys()] });
    for (const project of snapshot.getProjects()) if (project.configFileName !== undefined) this.projects.set(project.configFileName, project);
  }

  /** The project of a tsconfig opened at the start. */
  project(config: string): Project {
    const project = this.projects.get(config);
    if (project === undefined) throw new Error(`The compiler has no project ${config}`);
    return project;
  }

  close(): void {
    this.api.close();
  }
}

/** Whether a symbol is an alias (an import, a re-export) of another. */
export function isAlias(symbol: TsSymbol): boolean {
  return (symbol.flags & SymbolFlags.Alias) !== 0;
}
