import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileHashOf, sortedByPath } from './file-hashes.js';
import type { GeneratedFile } from './generated-file.js';

/**
 * What `generate --update` does with a file it generates.
 *
 * - create: the file is not in the output yet.
 * - overwrite: the file is as the CLI wrote it (its hash is the one the
 *   manifest recorded), so the user has not changed it.
 * - unchanged: the file already has the content this generation writes.
 * - keep-changed: the file differs from what the manifest recorded, or the
 *   manifest records no hash for it. The user may have changed it, so it is
 *   not overwritten, and it is listed.
 * - keep-yours: a user-owned file (db/instance.ts) that exists. It is kept,
 *   as without --update.
 */
export type UpdateAction = 'create' | 'overwrite' | 'unchanged' | 'keep-changed' | 'keep-yours';

export interface PlannedUpdate {
  file: GeneratedFile;
  action: UpdateAction;
}

/**
 * The hashes the last generation recorded in the manifest (files). None when
 * there is no manifest, it is not JSON, or it records no hashes: then every
 * file that differs from this generation is kept.
 */
export function readRecordedHashes(manifestPath: string): Record<string, string> {
  if (!existsSync(manifestPath)) return {};
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    return {};
  }
  const files = typeof manifest === 'object' && manifest !== null ? (manifest as { files?: unknown }).files : undefined;
  if (typeof files !== 'object' || files === null || Array.isArray(files)) return {};
  return Object.fromEntries(
    Object.entries(files).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

/**
 * Decide what --update does with every file this generation writes. A file
 * on disk is overwritten only when its hash is still the one the manifest
 * recorded, so a file the user changed is never overwritten.
 */
export function planUpdate(
  outputDir: string,
  files: readonly GeneratedFile[],
  recorded: Readonly<Record<string, string>>,
): PlannedUpdate[] {
  return files.map((file): PlannedUpdate => {
    const fullPath = join(outputDir, file.path);
    if (!existsSync(fullPath)) return { file, action: 'create' };
    if (file.userOwned === true) return { file, action: 'keep-yours' };
    const onDisk = fileHashOf(readFileSync(fullPath));
    if (onDisk === fileHashOf(file.content)) return { file, action: 'unchanged' };
    if (Object.hasOwn(recorded, file.path) && recorded[file.path] === onDisk) return { file, action: 'overwrite' };
    return { file, action: 'keep-changed' };
  });
}

/**
 * The files the last generation wrote (recorded in the manifest) that this
 * one no longer does and that are still in the output, sorted by path, with
 * the hashes the manifest recorded for them: a file this version renamed or
 * moved, or a file of a feature that is now disabled.
 *
 * The CLI never deletes a file, but an old file left beside the new ones can
 * fail to compile, so it lists them for the user to delete. The manifest is a
 * file anyone who edits the project can change, so a recorded path that leaves
 * the output directory is not listed.
 */
export function leftoversOf(
  outputDir: string,
  files: readonly GeneratedFile[],
  recorded: Readonly<Record<string, string>>,
): Record<string, string> {
  const generated = new Set(files.map((file) => file.path));
  return sortedByPath(
    Object.fromEntries(
      Object.entries(recorded).filter(
        ([path]) => !generated.has(path) && isInside(outputDir, path) && existsSync(join(outputDir, path)),
      ),
    ),
  );
}

/** Whether a path, taken from a directory, stays below that directory. */
function isInside(directory: string, path: string): boolean {
  const [first] = relative(directory, join(directory, path)).split(sep);
  return first !== '' && first !== '..';
}
