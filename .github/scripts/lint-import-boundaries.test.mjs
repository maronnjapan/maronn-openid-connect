import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  lintSource,
  ownerOf,
  parseImports,
  parseOwnerBlocks,
  readRequires,
} from './lint-import-boundaries.mjs';

const HONO = 'hono';
const NEXTJS = 'nextjs';
const REQUIRES = new Map([
  ['par', []],
  ['introspection', []],
  ['jwt-introspection-response', ['introspection']],
]);

const lint = (path, source, layout = HONO) => lintSource({ path, source, layout, requires: REQUIRES });
const rulesOf = (violations) => violations.map((violation) => violation.rule);

describe('ownerOf', () => {
  it('should give a file under features/<id>/ to that feature', () => {
    assert.deepEqual(ownerOf('features/par/store.ts', HONO), { kind: 'feature', id: 'par' });
  });

  it('should give a file under db/<kind>/ to that db kind', () => {
    assert.deepEqual(ownerOf('db/sql/stores.ts', HONO), { kind: 'db', id: 'sql' });
  });

  it('should give features/feature.ts and features/enabled.ts to the base', () => {
    assert.deepEqual(
      [ownerOf('features/feature.ts', HONO), ownerOf('features/enabled.ts', HONO)],
      [{ kind: 'base' }, { kind: 'base' }],
    );
  });

  it('should give db/index.ts and every other file to the base', () => {
    assert.deepEqual(
      [ownerOf('db/index.ts', HONO), ownerOf('endpoints/token/pipeline.ts', HONO)],
      [{ kind: 'base' }, { kind: 'base' }],
    );
  });

  it('should give a Next.js route group (<id>) to that feature', () => {
    assert.deepEqual(ownerOf('(par)/par/route.ts', NEXTJS), { kind: 'feature', id: 'par' });
  });

  it('should give a file under _oidc-provider/features/<id>/ to that feature in Next.js', () => {
    assert.deepEqual(ownerOf('_oidc-provider/features/jarm/response-mode.ts', NEXTJS), {
      kind: 'feature',
      id: 'jarm',
    });
  });

  it('should give _oidc-provider/features/enabled.ts and features/feature.ts to the base in Next.js', () => {
    assert.deepEqual(
      [ownerOf('_oidc-provider/features/enabled.ts', NEXTJS), ownerOf('_oidc-provider/features/feature.ts', NEXTJS)],
      [{ kind: 'base' }, { kind: 'base' }],
    );
  });
});

describe('parseImports', () => {
  it('should read the local names and the lines of a multi-line named import', () => {
    const imports = parseImports(
      ["import {", "  a,", "  b as c,", "  type D,", "} from './x.js';", ''].join('\n'),
    );

    assert.deepEqual(imports, [{ specifier: './x.js', names: ['a', 'c', 'D'], line: 1, endLine: 5 }]);
  });

  it('should read default, namespace and side-effect imports', () => {
    const imports = parseImports(
      ["import x from 'x';", "import * as y from 'y';", "import './z.js';", ''].join('\n'),
    );

    assert.deepEqual(imports, [
      { specifier: 'x', names: ['x'], line: 1, endLine: 1 },
      { specifier: 'y', names: ['y'], line: 2, endLine: 2 },
      { specifier: './z.js', names: [], line: 3, endLine: 3 },
    ]);
  });

  it('should read a re-export as an import without local names', () => {
    const imports = parseImports("export { a } from './a.js';\n");

    assert.deepEqual(imports, [{ specifier: './a.js', names: [], line: 1, endLine: 1 }]);
  });
});

describe('parseOwnerBlocks', () => {
  it('should split a pipeline into the blocks of its markers, with their features', () => {
    const source = [
      'export async function run(c) {',
      '  try {',
      '    // [parse-request] Parse',
      '    const params = await parse(c);',
      '',
      '    // [resolve-pushed-request] (feature: par) Expand',
      '    const expanded = await expand(c, params);',
      '',
      '    // [respond] Respond',
      '    return respond(c, expanded);',
      '  } catch (error) {',
      '    return fail(c, error);',
      '  }',
      '}',
      '',
    ].join('\n');

    assert.deepEqual(parseOwnerBlocks(source), [
      { id: 'parse-request', feature: undefined, startLine: 3, endLine: 5 },
      { id: 'resolve-pushed-request', feature: 'par', startLine: 6, endLine: 8 },
      { id: 'respond', feature: undefined, startLine: 9, endLine: 10 },
    ]);
  });
});

describe('readRequires', () => {
  it('should read the requires of every registry entry', () => {
    const registry = [
      "  { id: 'introspection', tier: 'stable', requires: [], packages: [] },",
      "  { id: 'jwt-introspection-response', tier: 'experimental', requires: ['introspection'], packages: [] },",
      '',
    ].join('\n');

    assert.deepEqual(
      readRequires(registry),
      new Map([
        ['introspection', []],
        ['jwt-introspection-response', ['introspection']],
      ]),
    );
  });
});

describe('lintSource', () => {
  describe('base', () => {
    it('should accept a base file that imports the hook plumbing of features/', () => {
      const source = [
        "import { features } from '../../features/enabled.js';",
        "import { tokenGrantsOf } from '../../features/feature.js';",
        '',
      ].join('\n');

      assert.deepEqual(lint('endpoints/token/steps/validate-grant-type.ts', source), []);
    });

    it('should accept features/enabled.ts importing the feature.ts of each feature', () => {
      const source = [
        "import type { Feature } from './feature.js';",
        "import { par } from './par/feature.js';",
        '',
      ].join('\n');

      assert.deepEqual(lint('features/enabled.ts', source), []);
    });

    it('should reject features/enabled.ts importing anything else of a feature', () => {
      const source = "import { parStore } from './par/store.js';\n";

      assert.deepEqual(rulesOf(lint('features/enabled.ts', source)), ['base-imports-feature']);
    });

    it('should reject a base file that imports a feature directory', () => {
      const source = "import { parStore } from '../../../features/par/store.js';\n";

      assert.deepEqual(rulesOf(lint('endpoints/authorize/steps/parse-request.ts', source)), [
        'base-imports-feature',
      ]);
    });

    it('should reject a base file that imports the experimental package', () => {
      const source = "import { PAR } from '@maronn-openid-connect/experimental/par';\n";

      assert.deepEqual(rulesOf(lint('config.ts', source)), ['base-imports-experimental']);
    });

    it('should reject a base file that imports the google-login package', () => {
      const source = "import { x } from '@maronn-openid-connect/google-login';\n";

      assert.deepEqual(rulesOf(lint('views.tsx', source)), ['base-imports-experimental']);
    });

    it('should reject a base file that imports one db kind instead of db/index', () => {
      const source = "import { createDatabase } from './db/memory/index.js';\n";

      assert.deepEqual(rulesOf(lint('app.ts', source)), ['base-imports-db-kind']);
    });

    it('should accept db/index.ts re-exporting the db kind it is rendered with', () => {
      assert.deepEqual(lint('db/index.ts', "export * from './memory/index.js';\n"), []);
    });
  });

  describe('features', () => {
    it('should accept a feature that imports a feature it requires', () => {
      const source = "import { respondIntrospection } from '../../introspection/endpoints/introspection/steps/respond.js';\n";

      assert.deepEqual(lint('features/jwt-introspection-response/steps/sign-response.ts', source), []);
    });

    it('should reject a feature that imports a feature it does not require', () => {
      const source = "import { parStore } from '../par/store.js';\n";

      assert.deepEqual(rulesOf(lint('features/introspection/feature.ts', source)), [
        'feature-imports-unrequired-feature',
      ]);
    });

    it('should accept a feature that imports the base and the experimental package', () => {
      const source = [
        "import { step } from '../../../endpoints/step.js';",
        "import { PAR } from '@maronn-openid-connect/experimental/par';",
        '',
      ].join('\n');

      assert.deepEqual(lint('features/par/steps/resolve-pushed-request.ts', source), []);
    });
  });

  describe('db', () => {
    it('should reject a db kind that imports a feature', () => {
      const source = "import { parStore } from '../../features/par/store.js';\n";

      assert.deepEqual(rulesOf(lint('db/kv/stores.ts', source)), ['db-imports-feature']);
    });

    it('should reject a db kind that imports another db kind', () => {
      const source = "import { hashPassword } from '../sql/users.js';\n";

      assert.deepEqual(rulesOf(lint('db/kv/users.ts', source)), ['db-imports-other-db']);
    });
  });

  describe('pipeline', () => {
    const pipeline = (blocks, imports) =>
      [
        ...imports,
        '',
        'export async function run(c) {',
        '  try {',
        ...blocks,
        '  } catch (error) {',
        '    return fail(c, error);',
        '  }',
        '}',
        '',
      ].join('\n');

    it('should accept a feature import used only in the block of that feature', () => {
      const source = pipeline(
        [
          '    // [parse-request] Parse',
          '    const params = await parse(c);',
          '    // [resolve-pushed-request] (feature: par) Expand',
          '    const expanded = await expand(c, params);',
          '    // [respond] Respond',
          '    return respond(c, expanded);',
        ],
        [
          "import { expand } from '../../features/par/steps/resolve-pushed-request.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { parse } from './steps/parse-request.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(lint('endpoints/authorize/pipeline.ts', source), []);
    });

    it('should reject a feature import used outside the block of that feature', () => {
      const source = pipeline(
        [
          '    // [parse-request] Parse',
          '    const params = await expand(c, await parse(c));',
          '    // [respond] Respond',
          '    return respond(c, params);',
        ],
        [
          "import { expand } from '../../features/par/steps/resolve-pushed-request.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { parse } from './steps/parse-request.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/authorize/pipeline.ts', source)), [
        'feature-import-outside-its-block',
      ]);
    });

    it('should reject a feature block that calls a base step', () => {
      const source = pipeline(
        [
          '    // [resolve-pushed-request] (feature: par) Expand',
          '    const params = await parse(c);',
          '    // [respond] Respond',
          '    return respond(c, params);',
        ],
        [
          "import { fail } from './steps/respond-error.js';",
          "import { parse } from './steps/parse-request.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/authorize/pipeline.ts', source)), [
        'feature-block-uses-base-import',
      ]);
    });

    it('should reject a pipeline that imports a core function', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c, sanitize(c));'],
        [
          "import { sanitize } from '@maronn-openid-connect/core';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/token/pipeline.ts', source)), ['pipeline-import-not-allowed']);
    });

    it('should allow a base pipeline to import endpoints/handler', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c);'],
        [
          "import { toResponse, type EndpointInput } from '../handler.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(lint('endpoints/token/pipeline.ts', source), []);
    });

    it('should allow a feature pipeline to import endpoints/handler', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c);'],
        [
          "import { toResponse, type EndpointInput } from '../../../../endpoints/handler.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(lint('features/par/endpoints/par/pipeline.ts', source), []);
    });

    it('should allow a feature pipeline to import the mappers of its feature', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c);'],
        [
          "import { pushedAuthorizationRequestOf } from '../../request.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(lint('features/par/endpoints/par/pipeline.ts', source), []);
    });

    it('should reject a feature pipeline that imports another module of its feature', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c);'],
        [
          "import { parConfig } from '../../config.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('features/par/endpoints/par/pipeline.ts', source)), ['pipeline-import-not-allowed']);
    });

    it('should reject a pipeline that imports another base module of endpoints/', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c);'],
        [
          "import { step } from '../step.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/token/pipeline.ts', source)), ['pipeline-import-not-allowed']);
    });

    it('should count a feature import read inside a template expression outside its block as a use', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c, `request_uri=${expand(c)}`);'],
        [
          "import { expand } from '../../features/par/steps/resolve-pushed-request.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/authorize/pipeline.ts', source)), [
        'feature-import-outside-its-block',
      ]);
    });

    it('should reject a feature block that reads a base import only inside a template expression', () => {
      const source = pipeline(
        [
          '    // [resolve-pushed-request] (feature: par) Expand',
          '    const label = `pushed ${parse(c)}`;',
          '    // [respond] Respond',
          '    return respond(c, label);',
        ],
        [
          "import { fail } from './steps/respond-error.js';",
          "import { parse } from './steps/parse-request.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/authorize/pipeline.ts', source)), [
        'feature-block-uses-base-import',
      ]);
    });

    it('should accept a feature pipeline holding the owner block of another feature', () => {
      const source = pipeline(
        [
          '    // [build-response] Build',
          '    const response = await build(c);',
          '    // [sign-response] (feature: jwt-introspection-response) Sign',
          '    const signed = await sign(c, response);',
          '    if (signed) return signed;',
          '    // [respond] Respond',
          '    return respond(c, response);',
        ],
        [
          "import { sign } from '../../../jwt-introspection-response/steps/sign-response.js';",
          "import { build } from './steps/build-response.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(lint('features/introspection/endpoints/introspection/pipeline.ts', source), []);
    });

    it('should accept the modules beside the pipeline', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c) as Outcome;'],
        [
          "import type { Outcome } from './outcome.js';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(lint('endpoints/jwks/pipeline.ts', source), []);
    });

    it('should reject a pipeline that imports a framework, whichever it is', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return respond(c);'],
        [
          "import { Hono } from 'hono';",
          "import { NextResponse } from 'next/server';",
          "import { fail } from './steps/respond-error.js';",
          "import { respond } from './steps/respond.js';",
        ],
      );

      assert.deepEqual(rulesOf(lint('endpoints/jwks/pipeline.ts', source)), ['pipeline-import-not-allowed', 'pipeline-import-not-allowed']);
    });
  });

  describe('Next.js pipeline', () => {
    const path = '_oidc-provider/endpoints/token/pipeline.ts';
    const pipeline = (blocks, imports) =>
      [
        ...imports,
        '',
        'export async function token(request) {',
        '  try {',
        ...blocks,
        '  } catch (error) {',
        '    return oauthError(error);',
        '  }',
        '}',
        '',
      ].join('\n');

    it('should accept the steps, endpoints/handler and the blocks of the features, without the extension', () => {
      const source = pipeline(
        [
          '    // [validate-grant-type] Validate grant_type',
          '    const grantType = validateGrantTypeSupported(await request.text());',
          '    // [dispatch-ciba] (feature: ciba) Redeem an auth_req_id',
          '    const answered = await dispatchCiba(grantType);',
          '    if (answered) return answered;',
          '    // [respond] Respond',
          '    return toResponse(grantType);',
        ],
        [
          "import { dispatchCiba } from '../../features/ciba/steps/dispatch-ciba';",
          "import { toResponse } from '../handler';",
          "import { oauthError } from './steps/respond-error';",
          "import { validateGrantTypeSupported } from './steps/validate-grant-type';",
        ],
      );

      assert.deepEqual(lint(path, source, NEXTJS), []);
    });

    it('should accept the mappers of its feature in a pipeline of a feature', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return oauthError(parRequestOf(request));'],
        ["import { parRequestOf } from '../../request';", "import { oauthError } from './steps/respond-error';"],
      );

      assert.deepEqual(lint('_oidc-provider/features/par/endpoints/par/pipeline.ts', source, NEXTJS), []);
    });

    it('should reject a pipeline that imports the file of the framework', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return oauthError(routeHandlers(request));'],
        ["import { routeHandlers } from '../../nextjs';", "import { oauthError } from './steps/respond-error';"],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['pipeline-import-not-allowed']);
    });

    it('should reject a feature import used outside the block of that feature', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return (await dispatchCiba(request)) ?? oauthError(request);'],
        [
          "import { dispatchCiba } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should count a spread of a feature import outside its block as a use', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return oauthError([...grantsOf(request)]);'],
        [
          "import { grantsOf } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should not take the // of a URL in a template literal for a comment', () => {
      const source = pipeline(
        ['    // [respond] Respond', '    return oauthError(`https://${request.host}`, dispatchCiba(request));'],
        [
          "import { dispatchCiba } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should read the names after a quote that no quote closes on its line, as in a regex literal', () => {
      const source = pipeline(
        [
          '    // [respond] Respond',
          "    if (/['\"]/.test(request.url)) return dispatchCiba(request);",
          "    return oauthError('invalid_request');",
        ],
        [
          "import { dispatchCiba } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should not take the // of a URL in a string literal for a comment', () => {
      const source = pipeline(
        ['    // [respond] Respond', "    return oauthError('https://example.com', dispatchCiba(request));"],
        [
          "import { dispatchCiba } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should read the names after a backtick that no backtick closes, as in a regex literal', () => {
      const source = pipeline(
        [
          '    // [respond] Respond',
          '    if (/`/.test(request.url)) return oauthError(request);',
          '    return dispatchCiba(request);',
        ],
        [
          "import { dispatchCiba } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should read the names after a /* that nothing closes, as in a regex literal', () => {
      const source = pipeline(
        [
          '    // [respond] Respond',
          '    if (/\\/*/.test(request.url)) return oauthError(request);',
          '    return dispatchCiba(request);',
        ],
        [
          "import { dispatchCiba } from '../../features/ciba/grant';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-import-outside-its-block']);
    });

    it('should not count the names of a multi-line import as a use outside the blocks', () => {
      const source = pipeline(
        [
          '    // [validate-refresh-token-grant] (feature: refresh-token) Validate',
          '    const refreshed = await validateRefreshTokenGrant(request);',
          '    // [issue-refresh-token] (feature: refresh-token) Issue',
          '    const token = await issueRefreshToken(refreshed);',
          '    // [respond] Respond',
          '    return oauthError(token);',
        ],
        [
          'import {',
          '  issueRefreshToken,',
          '  validateRefreshTokenGrant,',
          "} from '../../features/refresh-token/token';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(lint(path, source, NEXTJS), []);
    });

    it('should accept _oidc-provider/features/enabled.ts importing the extensionless feature.ts of each feature', () => {
      const source = "import { par } from './par/feature';\n\nexport const features = [\n  par,\n];\n";

      assert.deepEqual(lint('_oidc-provider/features/enabled.ts', source, NEXTJS), []);
    });

    it('should reject another base file importing the feature.ts of a feature', () => {
      const source = "import { par } from './features/par/feature';\n";

      assert.deepEqual(rulesOf(lint('_oidc-provider/provider.ts', source, NEXTJS)), ['base-imports-feature']);
    });

    it('should let the route.ts of a route group import the endpoint of its feature, and no other route.ts', () => {
      const source = "import { parRoute } from '../../_oidc-provider/features/par/endpoints/par/pipeline';\nexport const { POST } = routeHandlers(parRoute);\n";

      assert.deepEqual(
        [lint('(par)/par/route.ts', source, NEXTJS), rulesOf(lint('oauth/par/route.ts', source, NEXTJS))],
        [[], ['base-imports-feature']],
      );
    });

    it('should reject a block of a feature that uses a name imported from the base', () => {
      const source = pipeline(
        ['    // [dispatch-ciba] (feature: ciba) Redeem', '    return oauthError(await dispatchCiba(request));'],
        [
          "import { dispatchCiba } from '../../features/ciba/steps/dispatch-ciba';",
          "import { oauthError } from './steps/respond-error';",
        ],
      );

      assert.deepEqual(rulesOf(lint(path, source, NEXTJS)), ['feature-block-uses-base-import']);
    });
  });

  it('should skip test files', () => {
    const source = "import { parStore } from '../../features/par/store.js';\n";

    assert.deepEqual(lint('endpoints/authorize/steps/parse-request.test.ts', source), []);
  });
});
