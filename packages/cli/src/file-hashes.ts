import { createHash } from 'node:crypto';
import type { GeneratedFile } from './generated-file.js';

/**
 * The SHA-256 (hex) of a file's content as the CLI writes it (UTF-8).
 * `sha256sum <file>` prints the same digest for a file nobody has changed.
 */
export function fileHashOf(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

/**
 * The hash of every file the CLI writes, keyed by its path in the output, for
 * the manifest (files). The paths are sorted, so the same inputs keep
 * producing a byte-identical manifest. A user-owned file (db/instance.ts) is
 * left out: the CLI never overwrites it, so there is nothing to compare it to.
 */
export function fileHashesOf(files: readonly GeneratedFile[]): Record<string, string> {
  const hashes: Record<string, string> = {};
  const owned = files.filter((file) => file.userOwned !== true);
  for (const file of [...owned].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hashes[file.path] = fileHashOf(file.content);
  }
  return hashes;
}
