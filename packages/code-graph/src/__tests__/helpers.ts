/**
 * Compile small sources for the tests: the files go to a temporary directory
 * with a tsconfig.json, compiled as one root (`lib`) with the compiler the
 * package uses.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Resolver, type FileResolution } from '../resolve.js';
import type { AnalysisRoot } from '../roots.js';
import { Compiler, type SourceFile } from '../ts.js';

export interface Fixture {
  file(module?: string): SourceFile;
  resolution(module?: string): FileResolution;
  resolver: Resolver;
  dispose(): void;
}

/** Compile files (path under src/ → text) as the root `lib`. */
export function compile(files: Record<string, string>): Fixture {
  const directory = mkdtempSync(join(tmpdir(), 'code-graph-'));
  const config = join(directory, 'tsconfig.json');
  const text = JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', strict: true, noEmit: true, jsx: 'preserve', types: [] }, include: ['src/**/*'] });
  writeFileSync(config, text);
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, 'src', path)), { recursive: true });
    writeFileSync(join(directory, 'src', path), source);
  }
  const compiler = new Compiler(directory, new Map([[config, text]]));
  const project = compiler.project(config);
  const roots: AnalysisRoot[] = [{ name: 'lib', directory: 'src', exclude: [], project: '.' }];
  const resolver = new Resolver(project, { repository: directory, roots, isFunction: () => true, paragraph: (words) => words });
  const file = (module = 'a.ts') => {
    const found = project.program.getSourceFile(join(directory, 'src', module));
    if (found === undefined) throw new Error(`No source for ${module}`);
    return found;
  };
  return {
    file,
    resolution: (module) => resolver.resolve([file(module)]),
    resolver,
    dispose() {
      compiler.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
