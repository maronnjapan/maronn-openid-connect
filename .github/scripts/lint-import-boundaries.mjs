/**
 * The import boundaries of the apps the CLI extracts its generated code from
 * (apps/hono/src/oidc-provider, apps/nextjs/src/app).
 *
 * Every file there belongs to the base, to one feature or to one db kind, by
 * its path. The CLI generates a provider by copying the base, the directories
 * of the enabled features and one db kind, and by deleting the owner blocks of
 * the disabled features from the pipelines. That only yields code that
 * compiles when the files keep to these rules:
 *
 *   - the base imports no feature directory, and neither the experimental nor
 *     the google-login package; it reaches the features through the hooks of
 *     features/feature.ts and the list of features/enabled.ts
 *   - the base imports the database through db/index.ts, never one db kind
 *   - a db kind imports no feature and no other db kind
 *   - features/<a>/ imports features/<b>/ only when the registry entry of a
 *     lists b in requires (packages/cli/src/registry.ts)
 *   - a pipeline (pipeline.ts; route.ts in Next.js) uses an identifier
 *     imported from features/<id>/ only in the owner blocks of that feature
 *     (`// [step-id] (feature: <id>) ...`)
 *   - in hono, a pipeline imports only its own steps, the modules beside it,
 *     the framework and feature directories, and an owner block of a feature
 *     uses no identifier imported from elsewhere. A Next.js route.ts keeps the
 *     imports of App Router code (core, the modules of _oidc-provider/)
 *
 * A Next.js route.ts with marker lines has an endpoint.ts beside it that
 * lists the same steps (lintEndpointMeta).
 *
 * Test files are not extracted and are not checked.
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
/** The frameworks a pipeline may import (its app, its request types). */
const FRAMEWORK_PACKAGES = ['hono', 'next', 'next/server', 'next/headers', 'next/navigation'];
// The edge module every Hono pipeline shares, relative to the provider root.
const HANDLER_MODULE = 'endpoints/handler.js';
// The module of a feature that takes the values of a request out for its steps.
const MAPPER_MODULE = 'request.js';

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

const MARKER = /^([ \t]*)\/\/ \[([a-z0-9-]+)\](?: \(feature: ([a-z0-9-]+)\))?/;

/**
 * The owner blocks of a pipeline: from a marker line to the line before the
 * next marker, or to the last line before the code leaves the marker's
 * indentation (the closing of the try block or the function). Lines are
 * 1-based; endLine is the last line of the block.
 */
export function parseOwnerBlocks(source) {
  const lines = source.split('\n');
  const blocks = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(MARKER);
    if (!match) continue;
    const indent = match[1].length;
    let end = index;
    for (let next = index + 1; next < lines.length; next += 1) {
      const line = lines[next];
      if (MARKER.test(line)) break;
      if (line.trim() !== '' && line.length - line.trimStart().length < indent) break;
      end = next;
    }
    blocks.push({ id: match[2], feature: match[3], startLine: index + 1, endLine: end + 1 });
  }
  return blocks;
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

function isPipeline(path, layout) {
  const name = posix.basename(path);
  return layout === 'nextjs' ? name === 'route.ts' : name === 'pipeline.ts';
}

/**
 * features/enabled.ts (Next.js: _oidc-provider/features.ts) is the list the
 * CLI renders: it imports the feature.ts of every enabled feature, and nothing
 * else of them.
 */
function isFeatureListEntry(path, target, layout) {
  if (layout === 'nextjs') {
    return path === '_oidc-provider/features.ts' && /^_oidc-provider\/features\/[a-z0-9-]+\/feature(\.(js|ts))?$/.test(target);
  }
  return path === 'features/enabled.ts' && /^features\/[a-z0-9-]+\/feature\.(js|ts)$/.test(target);
}

/** The path a relative specifier points to, relative to the extraction root. */
function targetOf(path, specifier) {
  if (!specifier.startsWith('.')) return undefined;
  return posix.normalize(posix.join(posix.dirname(path), specifier));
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

/**
 * The violations of one source file at path (relative to its extraction
 * root): [{ path, line, rule, message }].
 */
export function lintSource({ path, source, layout, requires }) {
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
      if (targetOwner?.kind === 'feature' && !isPipeline(path, layout) && !isFeatureListEntry(path, target, layout)) {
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
    // A pipeline of a feature may hold the owner blocks of another feature;
    // lintPipeline() checks that their imports stay inside them.
    if (
      owner.kind === 'feature' &&
      targetOwner?.kind === 'feature' &&
      targetOwner.id !== owner.id &&
      !isPipeline(path, layout)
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

  if (isPipeline(path, layout)) {
    violations.push(...lintPipeline({ path, source, layout, owner, imports }));
  }
  return violations;
}

function lintPipeline({ path, source, layout, owner, imports }) {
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
    // endpoints/handler.ts is the edge every pipeline shares: it reads the
    // dependencies from the framework context and sends the response a
    // pipeline describes.
    const handler = target === HANDLER_MODULE;
    // The mappers of a feature are in features/<id>/request.ts, one module
    // for all its endpoints, so its pipelines import them from two levels up.
    const ownMappers = owner.kind === 'feature' && target === `features/${owner.id}/${MAPPER_MODULE}`;
    if (
      layout === 'hono' &&
      !(beside || ownSteps || handler || ownMappers || feature !== undefined || FRAMEWORK_PACKAGES.includes(specifier))
    ) {
      report(
        line,
        'pipeline-import-not-allowed',
        `a pipeline imports only its steps, the modules beside it, endpoints/handler, the mappers of its feature, the framework and feature directories; import ${specifier} in a step`,
      );
    }
    for (const name of names) origins.set(name, { feature, line });
  }

  const lines = source.split('\n');
  const blocks = parseOwnerBlocks(source);
  const inBlock = new Set();
  for (const block of blocks) {
    for (let number = block.startLine; number <= block.endLine; number += 1) inBlock.add(number);
    const used = identifiersIn(lines.slice(block.startLine - 1, block.endLine));
    for (const name of used) {
      const origin = origins.get(name);
      if (origin === undefined) continue;
      if (origin.feature !== undefined && origin.feature !== block.feature) {
        report(
          block.startLine,
          'feature-import-outside-its-block',
          `${name} comes from features/${origin.feature}/ but is used in the block [${block.id}]${block.feature ? ` of ${block.feature}` : ''}`,
        );
      }
      if (layout === 'hono' && block.feature !== undefined && origin.feature === undefined) {
        report(
          block.startLine,
          'feature-block-uses-base-import',
          `the block [${block.id}] of ${block.feature} uses ${name}, which is not imported from features/${block.feature}/; pass the value in as an input of the step`,
        );
      }
    }
  }

  // Outside every block and every import declaration (the try / catch around
  // the blocks, the helpers of the file).
  const inImport = new Set();
  for (const { line, endLine } of imports) {
    for (let number = line; number <= endLine; number += 1) inImport.add(number);
  }
  const outside = lines.filter(
    (_, index) => !inBlock.has(index + 1) && !inImport.has(index + 1) && !/^\s*(import|export)\s/.test(lines[index]),
  );
  for (const name of identifiersIn(outside)) {
    const origin = origins.get(name);
    if (origin?.feature !== undefined) {
      report(
        origin.line,
        'feature-import-outside-its-block',
        `${name} comes from features/${origin.feature}/ but is used outside the owner blocks of that feature`,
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

/** The violations of every extraction root that exists under repositoryRoot. */
/**
 * Next.js: the endpoint.ts beside a route.ts with marker lines lists its steps
 * (the CLI reads it to remove the blocks of a disabled feature), so it names
 * the same steps, with the same features, in the same order.
 */
export function lintEndpointMeta({ path, routeSource, endpointSource }) {
  const markers = parseOwnerBlocks(routeSource).map(({ id, feature }) => ({ id, feature }));
  if (markers.length === 0) return [];
  const endpointPath = posix.join(posix.dirname(path), 'endpoint.ts');
  if (endpointSource === undefined) {
    return [{ path, line: 1, rule: 'endpoint-meta-missing', message: `${endpointPath} must list the steps of the markers of this route.ts` }];
  }
  const steps = [...endpointSource.matchAll(/\{ id: '([a-z0-9-]+)'(?:, feature: '([a-z0-9-]+)')?/g)].map((match) => ({
    id: match[1],
    feature: match[2],
  }));
  const describe = (list) => list.map(({ id, feature }) => (feature ? `${id} (${feature})` : id)).join(', ');
  if (describe(steps) === describe(markers)) return [];
  return [
    {
      path: endpointPath,
      line: 1,
      rule: 'endpoint-meta-mismatch',
      message: `the steps [${describe(steps)}] differ from the markers of route.ts [${describe(markers)}]`,
    },
  ];
}

export function lintRepository(repositoryRoot) {
  const requires = readRequires(readFileSync(join(repositoryRoot, REGISTRY_PATH), 'utf8'));
  const violations = [];
  for (const { root, layout } of EXTRACTION_ROOTS) {
    const directory = join(repositoryRoot, root);
    if (!existsSync(directory)) continue;
    for (const file of listSourceFiles(directory)) {
      const path = relative(directory, file).split('\\').join('/');
      const source = readFileSync(file, 'utf8');
      const found = [...lintSource({ path, source, layout, requires })];
      if (layout === 'nextjs' && !isTestFile(path) && posix.basename(path) === 'route.ts') {
        const endpointFile = join(dirname(file), 'endpoint.ts');
        found.push(
          ...lintEndpointMeta({
            path,
            routeSource: source,
            endpointSource: existsSync(endpointFile) ? readFileSync(endpointFile, 'utf8') : undefined,
          }),
        );
      }
      for (const violation of found) {
        violations.push({ ...violation, path: `${root}/${violation.path}` });
      }
    }
  }
  return violations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const violations = lintRepository(repositoryRoot);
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
