/** A function of the CLI that changed the content of a generated file. */
export interface ContentChange {
  /** The function, by its id in the code graph: `cli:generate.ts#transformPipeline`. */
  function: string;
  /** The content it was given. What it made of it is what the next change was given, or the content of the file. */
  before: string;
}

/** A file of the generated provider. */
export interface GeneratedFile {
  /** Relative path from output directory */
  path: string;
  /** File content */
  content: string;
  /**
   * The user writes this file (db/instance.ts): the CLI only creates it when it
   * does not exist yet and never overwrites it, not even with --force.
   */
  userOwned?: boolean;
  /**
   * The file of the apps it is made from, by its id in the code graph
   * (`hono:oidc-provider/endpoints/token/pipeline.ts`, `core:client-auth.ts`);
   * absent for a file the CLI writes itself (step-values.ts).
   *
   * This and changedBy are for the tools of the repository (the map): the run
   * writes neither to the output.
   */
  source?: string;
  /** The functions of the CLI that changed the content, in the order they ran. A function that left it as it was is not among them. */
  changedBy?: readonly ContentChange[];
}

/** The file with the content a function of the CLI made of its own, and the record of that function; the file itself when the content is the same. */
export function withContent(file: GeneratedFile, by: string, content: string): GeneratedFile {
  if (content === file.content) return file;
  return { ...file, content, changedBy: [...(file.changedBy ?? []), { function: by, before: file.content }] };
}
