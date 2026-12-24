/**
 * The lint of the comments of the provider's code: the code holds no prose,
 * and its words are in the comments files (apps/hono/comments,
 * apps/nextjs/comments, packages/experimental/comments,
 * packages/google-login/comments), which the function catalog and the
 * provider map read. The rules are packages/cli's extract/comments-lint.ts;
 * this runs them on the repository.
 *
 * It reads the built CLI: run `pnpm run build` first (CI does).
 *
 * Usage: node .github/scripts/lint-comments.mjs (pnpm run lint)
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPOSITORY_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(REPOSITORY_ROOT, 'packages/cli');

/** Run the lint on the repository and print what it finds; the exit code is 1 when it finds anything. */
async function main() {
  const rules = join(CLI, 'dist/extract/comments-lint.js');
  if (!existsSync(rules)) {
    console.error('packages/cli is not built: run pnpm run build first');
    process.exitCode = 1;
    return;
  }
  const { lintRepositoryComments } = await import(pathToFileURL(rules).href);
  const { readExtractionDefinition } = await import(pathToFileURL(join(CLI, 'dist/extract/templates.js')).href);
  const violations = lintRepositoryComments(readExtractionDefinition(CLI), CLI, REPOSITORY_ROOT);
  for (const violation of violations) console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  if (violations.length > 0) {
    console.error(`\n${violations.length} comment violation(s).`);
    process.exitCode = 1;
  } else {
    console.log('Comments verified.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
