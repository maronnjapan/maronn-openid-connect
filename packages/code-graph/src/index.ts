/**
 * The relations of the code of the provider, read with the TypeScript
 * compiler: the roots of the function catalog (roots.ts), what a call reaches
 * (resolve.ts), the calls and the implementations of a file (graph.ts), the
 * steps of a pipeline (steps.ts) and those of every file of the roots at once
 * (project.ts).
 * The build of the CLI and packages/map-analysis read the code through this
 * package, so `maronn-oidc explain` and the map tell the same relations.
 */
export { any, argumentsOf, calleeOf, children, choicesOf, codeText, endLine, FUNCTION_LIKE, is, isFunctionLike, isFunctionValue, lineAt, nameOf, startLine, stringOf, textOf, unwrap, walk, type AnyNode } from './ast.js';
export { callsWhenRun, catalogDeclarations, implementationCalls, implementationOf, implementationsByMember, readFileGraph, relationsOf, type FileGraph, type FileImplementation } from './graph.js';
export { readRelations, readSteps, rootModules, type CodeRelations, type FileSteps, type RelationsInput } from './project.js';
export { insideDefinition, Resolver, type FileResolution, type ResolverOptions } from './resolve.js';
export {
  EXTRACTION_PATH,
  isTestPath,
  isTestSupportPath,
  moduleOf,
  OVERLAY_CONFIG,
  overlayConfigs,
  overlayOf,
  pathOf,
  readRoots,
  rootPaths,
  rootPlaces,
  workingTreeFiles,
  type AnalysisRoot,
  type ExtractionDefinition,
  type RootFiles,
  type RootPlace,
} from './roots.js';
export {
  holdsSteps,
  importedSteps,
  readStep,
  stepGroups,
  stepProblems,
  stepRanges,
  stepsCalledBy,
  type PipelineStep,
  type StatementGroup,
  type StepDescription,
  type StepProblem,
  type StepRange,
} from './steps.js';
export {
  Compiler,
  createScanner,
  getLeadingCommentRanges,
  isAlias,
  LanguageVariant,
  SignatureKind,
  SymbolFlags,
  SyntaxKind,
  type Checker,
  type Node,
  type Overlay,
  type Project,
  type SourceFile,
  type TsSymbol,
  type TsType,
} from './ts.js';
export type * from './model.js';
