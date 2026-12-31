/**
 * The import boundaries of the apps the CLI extracts its generated code from
 * (apps/hono/src/oidc-provider, apps/nextjs/src/app).
 *
 * Every file there belongs to the base, to one feature or to one db kind, by
 * its path. The CLI generates a provider by copying the base, the directories
 * of the enabled features and one db kind, and by deleting the steps of the
 * disabled features from the pipelines, whole lines at a time. That only
 * yields code that compiles when the files keep to these rules:
 *
 *   - the base imports no feature directory, and neither the experimental nor
 *     the google-login package; it reaches the features through the hooks of
 *     features/feature.ts and the list of features/enabled.ts
 *   - the base imports the database through db/index.ts, never one db kind
 *   - a db kind imports no feature and no other db kind
 *   - features/<a>/ imports features/<b>/ only when the registry entry of a
 *     lists b in requires (packages/cli/src/registry.ts)
 *   - a pipeline (pipeline.ts) uses an identifier imported from
 *     features/<id>/ only in the steps of that feature (the statement that
 *     calls the function of the step, and those up to the next step), and a
 *     step of a feature uses no identifier imported from elsewhere
 *   - a pipeline, or a page that runs steps, calls one step in a statement,
 *     and a step shares no line with another statement
 *   - a value the statements of a step declare, and the code after the step
 *     reads, is in the produces of the step: the generator declares those as
 *     undefined where it leaves the step out
 *   - a pipeline imports only its own steps, the modules beside it,
 *     endpoints/handler.ts, the mappers of its feature and feature
 *     directories
 *
 * That no file but the one of the framework imports the framework, and that
 * the pipelines of the two trees are the same, is checked by
 * lint-provider-layers.mjs.
 *
 * Test files are not extracted and are not checked.
 *
 * The lines of the steps are those packages/code-graph finds
 * (src/steps.ts), as the generator and the map take them: run
 * `pnpm run build` first (CI does).
 *
 * Usage: node .github/scripts/lint-import-boundaries.mjs (pnpm run lint)
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The roots the CLI extracts from, with the layout of their paths. */
export const EXTRACTION_ROOTS = [
  { root: 'apps/hono/src/oidc-provider', layout: 'hono' },
  { root: 'apps/nextjs/src/app', layout: 'nextjs' },
];

const REGISTRY_PATH = 'packages/cli/src/registry.ts';
const RESTRICTED_PACKAGES = ['@maronn-openid-connect/experimental', '@maronn-openid-connect/google-login'];
// The module every pipeline shares, relative to the provider root.
const HANDLER_MODULE = 'endpoints/handler';
// The module of a feature that takes the values of a request out for its steps.
const MAPPER_MODULE = 'request';

/**
 * The owner of a file, by its path relative to the extraction root:
 * { kind: 'feature', id }, { kind: 'db', id } or { kind: 'base' }.
 */
export function ownerOf(path, layout) {
  const segments = path.split('/');
  if (layout === 'nextjs') {
    const group = segments.find((segment) => /^\([a-z0-9-]+\)$/.test(segment));
    if (group) return { kind: 'feature', id: group.slice(1, -1) };
    if (segments[0] === '_oidc-provider') {
      return ownerWithin(segments.slice(1));
    }
    return { kind: 'base' };
  }
  return ownerWithin(segments);
}

function ownerWithin(segments) {
  // features/feature.ts (the hooks) and features/enabled.ts (the list the CLI
  // renders) are the base's way to reach the features.
  if (segments[0] === 'features' && segments.length > 2) return { kind: 'feature', id: segments[1] };
  if (segments[0] === 'db' && segments.length > 2) return { kind: 'db', id: segments[1] };
  return { kind: 'base' };
}

/**
 * The import and re-export declarations of a module: their specifier, the
 * local names they bind (none for a re-export or a side-effect import) and the
 * line they start on.
 */
export function parseImports(source) {
  const imports = [];
  const declaration =
    /^[ \t]*(import|export)[ \t]+(?:type[ \t]+)?([^;'"]*?)[ \t]*from[ \t]*['"]([^'"]+)['"]|^[ \t]*import[ \t]+['"]([^'"]+)['"]/gm;
  for (const match of source.matchAll(declaration)) {
    const line = source.slice(0, match.index).split('\n').length;
    const endLine = line + match[0].split('\n').length - 1;
    if (match[4] !== undefined) {
      imports.push({ specifier: match[4], names: [], line, endLine });
      continue;
    }
    const names = match[1] === 'import' ? bindingNames(match[2]) : [];
    imports.push({ specifier: match[3], names, line, endLine });
  }
  return imports;
}

function bindingNames(clause) {
  const names = [];
  const named = clause.match(/\{([\s\S]*)\}/);
  const outside = clause.replace(/\{[\s\S]*\}/, '').trim();
  for (const part of outside.split(',').map((value) => value.trim()).filter(Boolean)) {
    const namespace = part.match(/^\*\s+as\s+([\w$]+)$/);
    names.push(namespace ? namespace[1] : part);
  }
  if (named) {
    for (const entry of named[1].split(',').map((value) => value.trim()).filter(Boolean)) {
      const withoutType = entry.replace(/^type\s+/, '');
      const alias = withoutType.match(/\s+as\s+([\w$]+)$/);
      names.push(alias ? alias[1] : withoutType);
    }
  }
  return names;
}

/** The requires of every entry of packages/cli/src/registry.ts, by feature id. */
export function readRequires(registrySource) {
  const requires = new Map();
  const entry = /\{\s*id:\s*'([a-z0-9-]+)'[^\n]*?requires:\s*\[([^\]]*)\]/g;
  for (const match of registrySource.matchAll(entry)) {
    const ids = [...match[2].matchAll(/'([a-z0-9-]+)'/g)].map((id) => id[1]);
    requires.set(match[1], ids);
  }
  return requires;
}

function isTestFile(path) {
  return /\.test\.tsx?$/.test(path);
}

/** Whether a file runs the steps of an endpoint. */
function isPipeline(path) {
  return posix.basename(path) === 'pipeline.ts';
}

/**
 * features/enabled.ts (Next.js: _oidc-provider/features/enabled.ts) is the
 * list the CLI renders: it imports the feature.ts of every enabled feature,
 * and nothing else of them.
 */
function isFeatureListEntry(path, target, layout) {
  if (layout === 'nextjs') {
    return path === '_oidc-provider/features/enabled.ts' && /^_oidc-provider\/features\/[a-z0-9-]+\/feature(\.(js|ts))?$/.test(target);
  }
  return path === 'features/enabled.ts' && /^features\/[a-z0-9-]+\/feature\.(js|ts)$/.test(target);
}

/** The path a relative specifier points to, relative to the extraction root. */
function targetOf(path, specifier) {
  if (!specifier.startsWith('.')) return undefined;
  return posix.normalize(posix.join(posix.dirname(path), specifier));
}

/** The module at a path, relative to the provider of its tree and without an extension. */
function providerModuleOf(target) {
  return target?.replace(/^_oidc-provider\//, '').replace(/\.[jt]s$/, '');
}

function isRestrictedPackage(specifier) {
  return RESTRICTED_PACKAGES.some((name) => specifier === name || specifier.startsWith(`${name}/`));
}

/**
 * The identifiers a range of lines uses, without strings and comments. The
 * expressions of a template literal (`${name}`) are code, so the names they
 * read count; only the text of the template is left out.
 */
function identifiersIn(lines) {
  // A spread is no property access: ...name reads name.
  const code = codeWithoutLiterals(lines.join('\n')).replace(/\.\.\./g, ' ');
  return new Set(code.match(/(?<![\w$.])[A-Za-z_$][\w$]*/g) ?? []);
}

/**
 * The code with its comments, its string literals and the text of its
 * template literals blanked, read once from the start (as packages/cli's
 * extract/source.ts does): the expressions of `${…}` stay (the strings and
 * templates in them are read by the same rules), and the // of a URL in a
 * string or a template is no comment. An opener that nothing closes (a quote
 * on its line, a backtick or a /* before the end, as in the regex literals
 * /['"]/ and /`/) opens nothing, and the code after it is read: a name missed
 * would hide a violation. Regex literals are not told apart otherwise.
 */
function codeWithoutLiterals(code) {
  let result = '';
  // The brace depth at which each open `${` of a template literal started.
  const substitutions = [];
  let depth = 0;
  let index = 0;
  while (index < code.length) {
    const char = code[index];
    const next = code[index + 1];
    // Where the comment, the literal or the text of a template that starts here ends; undefined for code.
    let end;
    if (char === '/' && next === '*') {
      const close = code.indexOf('*/', index + 2);
      end = close === -1 ? undefined : close + 2;
    } else if (char === '/' && next === '/') {
      const close = code.indexOf('\n', index);
      end = close === -1 ? code.length : close;
    } else if (char === "'" || char === '"') {
      end = endOfQuoted(code, index, char);
    } else if (char === '`') {
      end = endOfTemplateText(code, index + 1, substitutions, depth);
    } else if (char === '}' && substitutions.length > 0 && substitutions[substitutions.length - 1] === depth) {
      // The `}` that closes a `${` goes back to the text of its template literal.
      substitutions.pop();
      end = endOfTemplateText(code, index + 1, substitutions, depth) ?? index + 1;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
    }
    if (end === undefined) {
      result += char;
      index += 1;
    } else {
      result += ' ';
      index = end;
    }
  }
  return result;
}

/**
 * The index after the string literal that opens at start, past escaped
 * characters; undefined when no quote closes it on its line (a quote in a
 * regex literal such as /['"]/ opens no string).
 */
function endOfQuoted(code, start, quote) {
  let index = start + 1;
  while (index < code.length && code[index] !== quote && code[index] !== '\n') {
    index += code[index] === '\\' ? 2 : 1;
  }
  return index < code.length && code[index] === quote ? index + 1 : undefined;
}

/**
 * The index after the text of a template literal from start: after its
 * closing backtick, or after a `${`, whose depth goes onto substitutions so
 * that the matching } returns to the text. Undefined when the code ends
 * first (a backtick in a regex literal such as /`/ opens no template).
 */
function endOfTemplateText(code, start, substitutions, depth) {
  let index = start;
  while (index < code.length) {
    const char = code[index];
    if (char === '\\') {
      index += 2;
    } else if (char === '`') {
      return index + 1;
    } else if (char === '$' && code[index + 1] === '{') {
      substitutions.push(depth);
      return index + 2;
    } else {
      index += 1;
    }
  }
  return undefined;
}

/** What each problem of the steps of a file (packages/code-graph stepProblems) asks for. */
const STEP_RULES = {
  'statement-runs-two-steps': (ids) => `one statement calls the steps ${ids.join(' and ')}; call each in a statement of its own, so the generator can leave one out`,
  'step-shares-its-line': (ids) => `the step ${ids.join(', ')} shares a line with other code; put its statements on lines of their own (the body of an if in braces), so the generator can leave it out`,
  'step-declares-unproduced': (ids, value) => `the step ${ids.join(', ')} declares ${value}, which the code after it reads; add it to the produces of the step, or declare it in the step that reads it, so the code still has it when the generator leaves the step out`,
};

/**
 * The violations of one source file at path (relative to its extraction
 * root): [{ path, line, rule, message }].
 *
 * steps: the lines of the steps the file runs, and problems: the statements
 * that keep it from being cut at them (packages/code-graph readSteps).
 */
export function lintSource({ path, source, layout, requires, steps = [], problems = [] }) {
  if (isTestFile(path)) return [];
  const owner = ownerOf(path, layout);
  const imports = parseImports(source);
  const violations = [];
  const report = (line, rule, message) => violations.push({ path, line, rule, message });

  for (const { specifier, line } of imports) {
    const target = targetOf(path, specifier);
    const targetOwner = target === undefined ? undefined : ownerOf(target, layout);

    if (owner.kind === 'base') {
      if (isRestrictedPackage(specifier)) {
        report(line, 'base-imports-experimental', `the base must not import ${specifier}; move the code into a feature directory`);
      }
      if (targetOwner?.kind === 'feature' && !isPipeline(path) && !isFeatureListEntry(path, target, layout)) {
        report(line, 'base-imports-feature', `the base must not import features/${targetOwner.id}/; use a hook of features/feature.ts`);
      }
      if (targetOwner?.kind === 'db' && path !== 'db/index.ts' && path !== '_oidc-provider/db/index.ts') {
        report(line, 'base-imports-db-kind', `the base must import the database through db/index.ts, not db/${targetOwner.id}/`);
      }
    }
    if (owner.kind === 'db') {
      if (targetOwner?.kind === 'feature') {
        report(line, 'db-imports-feature', `db/${owner.id}/ must not import features/${targetOwner.id}/`);
      }
      if (targetOwner?.kind === 'db' && targetOwner.id !== owner.id) {
        report(line, 'db-imports-other-db', `db/${owner.id}/ must not import db/${targetOwner.id}/`);
      }
    }
    // A pipeline of a feature may run the steps of another feature;
    // lintPipeline() checks that their imports stay inside them.
    if (
      owner.kind === 'feature' &&
      targetOwner?.kind === 'feature' &&
      targetOwner.id !== owner.id &&
      !isPipeline(path)
    ) {
      const required = requires.get(owner.id) ?? [];
      if (!required.includes(targetOwner.id)) {
        report(
          line,
          'feature-imports-unrequired-feature',
          `features/${owner.id}/ imports features/${targetOwner.id}/ without requires: ['${targetOwner.id}'] in ${REGISTRY_PATH}`,
        );
      }
    }
  }

  for (const { line, rule, steps: ids, value } of problems) report(line, rule, STEP_RULES[rule](ids, value));
  if (isPipeline(path)) {
    violations.push(...lintPipeline({ path, source, layout, owner, imports, steps }));
  }
  return violations;
}

/** Every step, those inside another one too, each with the numbers of its own lines (without those of the steps inside it). */
function stepsWithLines(steps) {
  return steps.flatMap((step) => {
    const inside = stepsWithLines(step.steps ?? []);
    const taken = new Set((step.steps ?? []).flatMap(({ start, end }) => numbersFrom(start, end)));
    return [{ ...step, lines: numbersFrom(step.start, step.end).filter((number) => !taken.has(number)) }, ...inside];
  });
}

function numbersFrom(start, end) {
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

function lintPipeline({ path, source, layout, owner, imports, steps }) {
  const violations = [];
  const report = (line, rule, message) => violations.push({ path, line, rule, message });
  // Which import each local name comes from, and the feature that owns it.
  const origins = new Map();
  for (const { specifier, names, line } of imports) {
    const target = targetOf(path, specifier);
    const targetOwner = target === undefined ? undefined : ownerOf(target, layout);
    const beside = specifier.startsWith('./') && !specifier.slice(2).includes('/');
    const ownSteps = specifier.startsWith('./steps/');
    const feature = targetOwner?.kind === 'feature' && targetOwner.id !== (owner.kind === 'feature' ? owner.id : undefined)
      ? targetOwner.id
      : undefined;
    // endpoints/handler.ts is what every pipeline shares: the values a handler
    // takes, and the ProviderResponse of the description a pipeline returns.
    const module = providerModuleOf(target);
    const handler = module === HANDLER_MODULE;
    // The mappers of a feature are in features/<id>/request.ts, one module
    // for all its endpoints, so its pipelines import them from two levels up.
    const ownMappers = owner.kind === 'feature' && module === `features/${owner.id}/${MAPPER_MODULE}`;
    if (!(beside || ownSteps || handler || ownMappers || feature !== undefined)) {
      report(
        line,
        'pipeline-import-not-allowed',
        `a pipeline imports only its steps, the modules beside it, endpoints/handler, the mappers of its feature and feature directories; import ${specifier} in a step`,
      );
    }
    for (const name of names) origins.set(name, { feature, line });
  }

  const lines = source.split('\n');
  const inStep = new Set();
  for (const step of stepsWithLines(steps)) {
    for (const number of step.lines) inStep.add(number);
    const used = identifiersIn(step.lines.map((number) => lines[number - 1]));
    for (const name of used) {
      const origin = origins.get(name);
      if (origin === undefined) continue;
      if (origin.feature !== undefined && origin.feature !== step.feature) {
        report(
          step.start,
          'feature-import-outside-its-step',
          `${name} comes from features/${origin.feature}/ but is used in the step ${step.id}${step.feature ? ` of ${step.feature}` : ''}`,
        );
      }
      if (step.feature !== undefined && origin.feature === undefined) {
        report(
          step.start,
          'feature-step-uses-base-import',
          `the step ${step.id} of ${step.feature} uses ${name}, which is not imported from features/${step.feature}/; pass the value in as an input of the step`,
        );
      }
    }
  }

  // Outside every step and every import declaration (the try / catch around
  // the steps, the helpers of the file).
  const inImport = new Set();
  for (const { line, endLine } of imports) {
    for (let number = line; number <= endLine; number += 1) inImport.add(number);
  }
  const outside = lines.filter(
    (_, index) => !inStep.has(index + 1) && !inImport.has(index + 1) && !/^\s*(import|export)\s/.test(lines[index]),
  );
  for (const name of identifiersIn(outside)) {
    const origin = origins.get(name);
    if (origin?.feature !== undefined) {
      report(
        origin.line,
        'feature-import-outside-its-step',
        `${name} comes from features/${origin.feature}/ but is used outside the steps of that feature`,
      );
    }
  }
  return violations;
}

function listSourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      if (entry === 'node_modules') continue;
      files.push(...listSourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(path);
    }
  }
  return files;
}

/**
 * The violations of every extraction root that exists under repositoryRoot.
 * stepsOf: the steps of the files, by path (packages/code-graph readSteps).
 */
export function lintRepository(repositoryRoot, stepsOf = new Map()) {
  const requires = readRequires(readFileSync(join(repositoryRoot, REGISTRY_PATH), 'utf8'));
  const violations = [];
  for (const { root, layout } of EXTRACTION_ROOTS) {
    const directory = join(repositoryRoot, root);
    if (!existsSync(directory)) continue;
    for (const file of listSourceFiles(directory)) {
      const path = relative(directory, file).split('\\').join('/');
      const source = readFileSync(file, 'utf8');
      for (const violation of lintSource({ path, source, layout, requires, ...stepsOf.get(`${root}/${path}`) })) {
        violations.push({ ...violation, path: `${root}/${violation.path}` });
      }
    }
  }
  return violations;
}

/** The steps of every pipeline and page of the repository, read with the built packages/code-graph. */
async function readRepositorySteps(repositoryRoot) {
  const built = join(repositoryRoot, 'packages/code-graph/dist/index.js');
  if (!existsSync(built)) throw new Error('packages/code-graph is not built: run pnpm run build first');
  const { EXTRACTION_PATH, readRoots, readSteps } = await import(pathToFileURL(built).href);
  return readSteps(repositoryRoot, readRoots(repositoryRoot, JSON.parse(readFileSync(join(repositoryRoot, EXTRACTION_PATH), 'utf8'))));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const violations = lintRepository(repositoryRoot, await readRepositorySteps(repositoryRoot));
  for (const violation of violations) {
    console.error(`${violation.path}:${violation.line}: ${violation.rule}: ${violation.message}`);
  }
  if (violations.length > 0) {
    console.error(`\n${violations.length} import boundary violation(s).`);
    process.exitCode = 1;
  } else {
    console.log('Import boundaries verified.');
  }
}
