/**
 * The lint of the comments of the provider's code: the code holds no prose,
 * and its words are the entries of the comments file (comments.json), each
 * with an id and its words in each language, which the function catalog and
 * the provider map read. The rules are packages/cli's
 * extract/comments-lint.ts; this runs them on the repository.
 *
 * It reads the built CLI: run `pnpm run build` first (CI does).
 *
 * Usage: node .github/scripts/lint-comments.mjs (pnpm run lint)
 *        node .github/scripts/lint-comments.mjs --missing en
 *
 * `--missing <language>` lists the ids of the entries that are not written
 * in a language (ja, en), one a line, in place of the lint: what is left to
 * translate.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPOSITORY_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(REPOSITORY_ROOT, 'packages/cli');

/** Run the lint on the repository and print what it finds; the exit code is 1 when it finds anything. */
async function main(args) {
  const rules = join(CLI, 'dist/extract/comments-lint.js');
  if (!existsSync(rules)) {
    console.error('packages/cli is not built: run pnpm run build first');
    process.exitCode = 1;
    return;
  }
  const { commentsCoverage, lintRepositoryComments } = await import(pathToFileURL(rules).href);
  const { readExtractionDefinition } = await import(pathToFileURL(join(CLI, 'dist/extract/templates.js')).href);
  const definition = readExtractionDefinition(CLI);
  const coverage = commentsCoverage(definition, CLI);
  if (args[0] === '--missing') {
    const ids = coverage?.missing[args[1]];
    if (ids === undefined) {
      console.error(`--missing takes a language of the comments file (${Object.keys(coverage?.missing ?? {}).join(', ')})`);
      process.exitCode = 1;
      return;
    }
    for (const id of ids) console.log(id);
    return;
  }
  const violations = lintRepositoryComments(definition, CLI, REPOSITORY_ROOT);
  for (const violation of violations) console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  if (violations.length > 0) {
    console.error(`\n${violations.length} comment violation(s).`);
    process.exitCode = 1;
    return;
  }
  const written = coverage === undefined ? '' : `: ${coverage.entries} entries (${Object.entries(coverage.missing).map(([language, ids]) => `${language} ${coverage.entries - ids.length}`).join(', ')})`;
  console.log(`Comments verified${written}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
