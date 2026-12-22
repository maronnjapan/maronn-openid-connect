import { createHash } from 'node:crypto';
import type { GeneratedFile } from './generated-file.js';

/**
 * The SHA-256 (hex) of a file's content, with CRLF line endings read as LF.
 *
 * The CLI writes LF, so for a file nobody has changed this is the digest
 * `sha256sum <file>` prints. A checkout that turned the line endings into
 * CRLF (core.autocrlf on Windows) keeps the same digest, so --update does not
 * take every file of such a checkout for one the user changed.
 */
export function fileHashOf(content: string | Uint8Array): string {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
  // latin1 maps each byte to one character and back, so only the CR before an LF goes.
  const lf = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return createHash('sha256').update(lf).digest('hex');
}

/**
 * The hash of every file the CLI writes, keyed by its path in the output, for
 * the manifest (files). The paths are sorted, so the same inputs keep
 * producing a byte-identical manifest. A user-owned file (db/instance.ts) is
 * left out: the CLI never overwrites it, so there is nothing to compare it to.
 */
export function fileHashesOf(files: readonly GeneratedFile[]): Record<string, string> {
  const written = files.filter((file) => file.userOwned !== true);
  return sortedByPath(Object.fromEntries(written.map((file) => [file.path, fileHashOf(file.content)])));
}

/** Hashes keyed by path, in the order of their paths. */
export function sortedByPath(hashes: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(hashes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
