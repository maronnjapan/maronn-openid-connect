import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { run } from '../index.js';
import { withoutNoteMarkers } from '../extract/comments.js';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, rmSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

describe('run', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'maronn-cli-test-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
    rmSync(testDir, { recursive: true, force: true });
  });

  function unexpectedDependencies(dir: string): string[] {
    return readdirSync(dir, { recursive: true }).filter(name =>
      /\.tsx?$/.test(name) && (
        /(\.test\.tsx?|test-helpers\.ts)$/.test(name) ||
        readFileSync(join(dir, name), 'utf8').includes('@maronn-openid-connect/experimental')
      ),
    );
  }

  it('should generate the extensions and their imports locally across frameworks', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const framework of ['hono', 'express', 'fastify', 'nextjs']) {
      const dir = join(testDir, framework);
      run(['generate', framework, '--enable', 'par,jarm,ciba,jwt-introspection-response,dynamic-client-registration', '-o', dir]);
      const root = framework === 'nextjs' ? join(dir, '_oidc-provider') : dir;
      for (const path of ['par/par-request', 'jarm/response-jwt', 'ciba/ciba-grant', 'jwt-introspection-response/response-jwt', 'dynamic-client-registration/registration-request']) {
        expect(existsSync(join(root, 'features', path + '.ts')), path).toBe(true);
      }
      expect(unexpectedDependencies(dir)).toEqual([]);
    }
    expect(log.mock.calls.flat().join('\n')).not.toContain('@maronn-openid-connect/experimental');
  });

  // core is generated into the output: core/ (_oidc-provider/core/ for Next.js) holds the sources of
  // apps/hono/src/oidc-provider/core without the tests, and no generated file imports a core package.
  describe('core in the output', () => {
    const coreSource = fileURLToPath(new URL('../../../../apps/hono/src/oidc-provider/core/', import.meta.url));
    const coreFiles = readdirSync(coreSource, { recursive: true })
      .filter((name) => name.endsWith('.ts') && !/(\.test\.ts|(^|\/)test-helpers\.ts)$/.test(name))
      .sort();
    const experimental = 'token-exchange,id-jag,device-authorization-grant,wag-draft-02';

    function generatedInto(framework: string): string {
      const dir = join(testDir, framework);
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', framework, '--enable', experimental, '-o', dir]);
      vi.restoreAllMocks();
      return dir;
    }

    function coreOf(dir: string, framework: string): string {
      return join(dir, framework === 'nextjs' ? '_oidc-provider/core' : 'core');
    }

    it('should copy the sources of core without the tests into core/, and into _oidc-provider/core/ for Next.js', () => {
      const copied = ['hono', 'express', 'fastify', 'nextjs'].map((framework) => {
        const core = coreOf(generatedInto(framework), framework);
        return readdirSync(core, { recursive: true }).filter((name) => name.endsWith('.ts')).sort();
      });
      expect(copied).toEqual([coreFiles, coreFiles, coreFiles, coreFiles]);
    });

    it('should import core from the copy in the output, not from the package', () => {
      const importing = ['hono', 'express', 'fastify', 'nextjs'].flatMap((framework) => {
        const dir = generatedInto(framework);
        return readdirSync(dir, { recursive: true })
          .filter((name) => /\.tsx?$/.test(name))
          .filter((name) => /['"]@maronn-openid-connect\/core['"/]/.test(readFileSync(join(dir, name), 'utf8')))
          .map((name) => `${framework}/${name}`);
      });
      expect(importing).toEqual([]);
    });

    it('should point the imports of core at core/index.ts, by its directory for Next.js', () => {
      const hono = readFileSync(join(generatedInto('hono'), 'resolvers.ts'), 'utf8');
      const nextjs = readFileSync(join(generatedInto('nextjs'), '_oidc-provider/resolvers.ts'), 'utf8');
      expect([hono.includes("from './core/index.js';"), nextjs.includes("from './core';")]).toEqual([true, true]);
    });

    it('should keep the code of core as apps/hono has it without its note markers, and only give its imports the .js extension outside Next.js', () => {
      const hono = coreOf(generatedInto('hono'), 'hono');
      const nextjs = coreOf(generatedInto('nextjs'), 'nextjs');
      const differing = coreFiles.filter((name) => {
        const source = withoutNoteMarkers(readFileSync(join(coreSource, name), 'utf8'));
        return (
          readFileSync(join(hono, name), 'utf8') !== source.replace(/from '(\.[^']*)'/g, "from '$1.js'") ||
          readFileSync(join(nextjs, name), 'utf8') !== source
        );
      });
      expect(differing).toEqual([]);
    });
  });

  // RP-Initiated Logout 1.0, Back-Channel Logout 1.0, Front-Channel Logout 1.0 and Session Management 1.0:
  // their helpers are generated into their feature directories, so no output imports the experimental package.
  it('should generate the logout features and their helpers locally across frameworks', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const framework of ['hono', 'express', 'fastify', 'nextjs']) {
      const dir = join(testDir, framework);
      run(['generate', framework, '--enable', 'rp-initiated-logout,backchannel-logout,frontchannel-logout,session-management', '-o', dir]);
      const root = framework === 'nextjs' ? join(dir, '_oidc-provider') : dir;
      for (const path of [
        'rp-initiated-logout/end-session-request',
        'rp-initiated-logout/decision',
        'rp-initiated-logout/redirect',
        'backchannel-logout/logout-token-claims',
        'backchannel-logout/logout-request',
        'frontchannel-logout/logout-uri',
        'session-management/session-state',
      ]) {
        expect(existsSync(join(root, 'features', path + '.ts')), path).toBe(true);
      }
      expect(unexpectedDependencies(dir)).toEqual([]);
    }
    const output = log.mock.calls.flat().join('\n');
    expect(output).not.toContain('@maronn-openid-connect/experimental');
    expect(output).not.toContain('Experimental features enabled');
    expect(output).toContain('Extension features enabled: rp-initiated-logout, backchannel-logout, frontchannel-logout, session-management');
  });

  it('should apply --fapi2 to the ordinary provider without adding a feature or a second implementation', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const framework of ['hono', 'express', 'fastify', 'nextjs']) {
      const dir = join(testDir, framework);
      run(['generate', framework, '--fapi2', '--enable', 'request-object,jarm', '-o', dir]);
      const root = framework === 'nextjs' ? join(dir, '_oidc-provider') : dir;
      const manifest = JSON.parse(readFileSync(join(dir, '.maronn-openid-connect.json'), 'utf8'));
      expect(unexpectedDependencies(dir)).toEqual([]);
      expect(manifest.preset).toBe('fapi2');
      expect(manifest.features).toMatchObject({ par: true, pkce: true, dpop: true, mtls: true, implicitFlow: false, hybridFlow: false });
      expect(manifest.features).not.toHaveProperty('fapi2');
      expect(existsSync(join(root, 'features', 'fapi2'))).toBe(false);
      const config = readFileSync(join(root, 'config.ts'), 'utf8');
      expect(config).toContain('requireSenderConstrainedAccessTokens: true');
      expect(config).toContain('refreshTokenRotationEnabled: false');
      expect(config).toContain('authorizationCodeTtl: 60');
      expect(readFileSync(join(root, 'features/par/config.ts'), 'utf8')).toContain("signedRequestAlgorithms: ['ES256', 'PS256']");
      expect(readFileSync(join(root, 'features/jarm/config.ts'), 'utf8')).toContain("signingAlg: 'ES256'");
    }
  });

  it('should keep message signing optional and reject conflicting generation flags', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate', 'hono', '--fapi2', '-o', testDir]);
    expect(existsSync(join(testDir, 'features/request-object'))).toBe(false);
    expect(existsSync(join(testDir, 'features/jarm'))).toBe(false);
    expect(readFileSync(join(testDir, 'features/par/config.ts'), 'utf8')).toContain('requirePushedAuthorizationRequests: true');
    for (const flags of [['--disable', 'pkce'], ['--enable', 'implicit-flow'], ['--flow', 'flow.json']]) {
      process.exitCode = undefined;
      run(['generate', 'hono', '--fapi2', ...flags, '-o', join(testDir, 'conflict')]);
      expect(process.exitCode).toBe(1);
      expect(existsSync(join(testDir, 'conflict'))).toBe(false);
    }
  });

  it('should show help when no arguments provided', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run([]);
    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toContain('Usage:');
    consoleSpy.mockRestore();
  });

  it('should show help with --help flag', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['--help']);
    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toContain('Usage:');
    consoleSpy.mockRestore();
  });

  it('should error on unknown command', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['unknown-cmd']);
    expect(consoleSpy).toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    consoleSpy.mockRestore();
    process.exitCode = undefined;
  });

  it('should error when framework is missing', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate']);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('Framework name is required'),
    );
    expect(process.exitCode).toBe(1);
    consoleSpy.mockRestore();
    process.exitCode = undefined;
  });

  it('should error for unknown framework', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate', 'unknown-framework']);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('Unknown framework'),
    );
    expect(process.exitCode).toBe(1);
    consoleSpy.mockRestore();
    process.exitCode = undefined;
  });

  it('should error on an unknown feature name', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['generate', 'hono', '-o', join(testDir, 'unused'), '--disable', 'unknown-feature']);
    expect(consoleSpy).toHaveBeenCalledWith(
      'Error: Unknown feature: "unknown-feature". Available features: pkce, refresh-token, client-credentials, introspection, revocation, request-object, form-post-response-mode, implicit-flow, hybrid-flow, oauth-authorization-server-metadata. Experimental features (disabled by default): token-exchange, device-authorization-grant, id-jag, wag-draft-02. Extension features (disabled by default): google-login, dpop, mtls, par, jarm, ciba, jwt-introspection-response, dynamic-client-registration, rp-initiated-logout, backchannel-logout, frontchannel-logout, session-management',
    );
    expect(process.exitCode).toBe(1);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should error when a feature is both enabled and disabled', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['generate', 'hono', '-o', join(testDir, 'unused'), '--enable', 'pkce', '--disable', 'pkce']);
    expect(consoleSpy).toHaveBeenCalledWith(
      'Error: Feature "pkce" cannot be both enabled and disabled',
    );
    expect(process.exitCode).toBe(1);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should list the available features in help output', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['--help']);
    const output = consoleSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toContain('--enable');
    expect(output).toContain('--disable');
    expect(output).toContain('pkce, refresh-token, client-credentials, introspection, revocation, request-object, form-post-response-mode, implicit-flow, hybrid-flow, oauth-authorization-server-metadata');
    consoleSpy.mockRestore();
  });

  it('should exit with a non-zero code when the entry file has no OIDC placeholders', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, "import { Hono } from 'hono';\nconst app = new Hono();\nexport default app;\n");
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(process.exitCode).toBe(1);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should leave the entry file unchanged when the entry file has no OIDC placeholders', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    const original = "import { Hono } from 'hono';\nconst app = new Hono();\nexport default app;\n";
    writeFileSync(entryFile, original);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(readFileSync(entryFile, 'utf-8')).toBe(original);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should exit with a non-zero code when only the import placeholder is present', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, "import { Hono } from 'hono';\n// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = new Hono();\n");
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(process.exitCode).toBe(1);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should leave the entry file unchanged when only the import placeholder is present', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    const original = "import { Hono } from 'hono';\n// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = new Hono();\n";
    writeFileSync(entryFile, original);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(readFileSync(entryFile, 'utf-8')).toBe(original);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should exit with a non-zero code when only the setup placeholder is present', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, "const app = new Hono();\n// <!-- OIDC_SETUP_PLACEHOLDER -->\n");
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(process.exitCode).toBe(1);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should leave the entry file unchanged when only the setup placeholder is present', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    const original = "const app = new Hono();\n// <!-- OIDC_SETUP_PLACEHOLDER -->\n";
    writeFileSync(entryFile, original);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(readFileSync(entryFile, 'utf-8')).toBe(original);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should name the missing placeholder in the error message', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, "import { Hono } from 'hono';\n// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = new Hono();\n");
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(errorSpy).toHaveBeenCalledWith(
      `Error: Entry file is missing the required OIDC placeholders: ${entryFile}`,
    );
    expect(errorSpy).toHaveBeenCalledWith('  Missing: // <!-- OIDC_SETUP_PLACEHOLDER -->');
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should print both required placeholders and the generated output location in the error message', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, "const app = new Hono();\n");
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    const output = errorSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toBe(
      [
        `Error: Entry file is missing the required OIDC placeholders: ${entryFile}`,
        '  Missing: // <!-- OIDC_IMPORT_PLACEHOLDER -->',
        '  Missing: // <!-- OIDC_SETUP_PLACEHOLDER -->',
        '',
        'Add both placeholder comments to the entry file and re-run `setup`:',
        '  // <!-- OIDC_IMPORT_PLACEHOLDER -->',
        '  const app = new Hono();',
        '  // <!-- OIDC_SETUP_PLACEHOLDER -->',
        '',
        `Generated files are in ${outputDir}, but the entry file was not patched.`,
      ].join('\n'),
    );
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should show the express app example in the error message for the express framework', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, 'const app = express();\n');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'express', '-o', outputDir, '-e', entryFile]);
    expect(errorSpy).toHaveBeenCalledWith('  const app = express();');
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should not print the start-the-server guidance when patching fails', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(entryFile, "const app = new Hono();\n");
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    const output = logSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output.includes('Start the server')).toBe(false);
    expect(output.includes('Next steps:')).toBe(false);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  // All the code of dpop is generated into features/dpop/: setup has no package to install for it.
  it('should print no install step in setup when only dpop is enabled', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(
      entryFile,
      "import { Hono } from 'hono';\n// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = new Hono();\n// <!-- OIDC_SETUP_PLACEHOLDER -->\n",
    );
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile, '--enable', 'dpop']);
    const output = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect([output.includes('Start the server'), output.includes('pnpm add')]).toEqual([true, false]);
    vi.restoreAllMocks();
  });

  // Each output has one file that knows its framework, and that file is the one the entry file imports.
  it.each(['hono', 'express', 'fastify'])('should import applyOidc from the file of the framework when setup patches an entry file for %s', (framework) => {
    const outputDir = join(testDir, 'oidc-provider');
    const entryFile = join(testDir, 'index.ts');
    writeFileSync(entryFile, '// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = create();\n// <!-- OIDC_SETUP_PLACEHOLDER -->\n');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['setup', framework, '-o', outputDir, '-e', entryFile]);
    vi.restoreAllMocks();

    expect(readFileSync(entryFile, 'utf-8')).toBe(
      `import { applyOidc } from './oidc-provider/${framework}.js';\nconst app = create();\napplyOidc(app);\n`,
    );
    expect(existsSync(join(outputDir, `${framework}.ts`))).toBe(true);
  });

  it('should report already patched and leave the file unchanged on a second setup run', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(
      entryFile,
      "import { Hono } from 'hono';\n// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = new Hono();\n// <!-- OIDC_SETUP_PLACEHOLDER -->\n",
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    vi.restoreAllMocks();
    const afterFirstRun = readFileSync(entryFile, 'utf-8');

    // --force: the first run filled outputDir, so a plain re-run would be
    // refused by the overwrite guard before reaching the patch step.
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile, '--force']);
    expect(logSpy).toHaveBeenCalledWith(`  Already patched (no changes): ${entryFile}`);
    expect(readFileSync(entryFile, 'utf-8')).toBe(afterFirstRun);
    expect(process.exitCode).toBe(undefined);
    vi.restoreAllMocks();
  });

  // The CLI wrote `./oidc-provider/apply.js` into the entry file before each output had a file of its framework.
  it.each([
    ['the call setup wrote', 'applyOidc(app);'],
    ['a call with options of the user', 'applyOidc(app, { signingKeyProvider });'],
  ])('should turn the import of apply.js an earlier version wrote to the file of the framework, beside %s', (_name, call) => {
    const outputDir = join(testDir, 'oidc-provider');
    const entryFile = join(testDir, 'index.ts');
    writeFileSync(entryFile, `import { applyOidc } from './oidc-provider/apply.js';\nconst app = create();\n${call}\n`);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    run(['setup', 'express', '-o', outputDir, '-e', entryFile]);

    expect(readFileSync(entryFile, 'utf-8')).toBe(
      `import { applyOidc } from './oidc-provider/express.js';\nconst app = create();\n${call}\n`,
    );
    expect(logSpy).toHaveBeenCalledWith(`  Updated the import of applyOidc(): ${entryFile}`);
    expect(process.exitCode).toBe(undefined);
    vi.restoreAllMocks();
  });

  it('should leave an import of applyOidc from an apply.js outside the output as it is', () => {
    const entryFile = join(testDir, 'index.ts');
    const entry = "import { applyOidc } from './mine/apply.js';\nconst app = create();\napplyOidc(app);\n";
    writeFileSync(entryFile, entry);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    run(['setup', 'hono', '-o', join(testDir, 'oidc-provider'), '-e', entryFile]);

    expect(readFileSync(entryFile, 'utf-8')).toBe(entry);
    expect(logSpy).toHaveBeenCalledWith(`  Already patched (no changes): ${entryFile}`);
    vi.restoreAllMocks();
  });

  it('should error when framework is missing for setup', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup']);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('Framework name is required'),
    );
    expect(process.exitCode).toBe(1);
    consoleSpy.mockRestore();
    process.exitCode = undefined;
  });

  it('should error when entry file does not exist', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', join(testDir, 'nonexistent.ts')]);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('Entry file not found'),
    );
    expect(process.exitCode).toBe(1);
    consoleSpy.mockRestore();
    process.exitCode = undefined;
  });

  it('should error when setup is requested for Next.js', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'nextjs', '-o', join(testDir, 'app')]);
    expect(consoleSpy).toHaveBeenCalledWith(
      'Error: setup is not supported for Next.js. Use: maronn-oidc generate nextjs --output ./src/app',
    );
    expect(process.exitCode).toBe(1);
    consoleSpy.mockRestore();
    process.exitCode = undefined;
  });

  it('should exit with a non-zero code when the output directory already contains generated files', () => {
    const outputDir = join(testDir, 'guarded-output');
    mkdirSync(outputDir, { recursive: true });
    writeFileSync(join(outputDir, 'config.ts'), 'export const mine = true;\n');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate', 'hono', '-o', outputDir]);
    expect(process.exitCode).toBe(1);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should leave existing files untouched when generate is refused', () => {
    const outputDir = join(testDir, 'guarded-output');
    mkdirSync(outputDir, { recursive: true });
    const customized = 'export const mine = true;\n';
    writeFileSync(join(outputDir, 'config.ts'), customized);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate', 'hono', '-o', outputDir]);
    expect(readFileSync(join(outputDir, 'config.ts'), 'utf-8')).toBe(customized);
    expect(existsSync(join(outputDir, 'app.ts'))).toBe(false);
    expect(existsSync(join(outputDir, '.maronn-openid-connect.json'))).toBe(false);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should list every existing file in the refusal message', () => {
    const outputDir = join(testDir, 'guarded-output');
    mkdirSync(join(outputDir, 'endpoints', 'token'), { recursive: true });
    writeFileSync(join(outputDir, 'config.ts'), '// a\n');
    writeFileSync(join(outputDir, 'store.ts'), '// b\n');
    writeFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), '// c\n');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['generate', 'hono', '-o', outputDir]);
    const output = errorSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toBe(
      [
        `Error: 3 file(s) already exist in ${outputDir}:`,
        '  config.ts',
        '  endpoints/token/pipeline.ts',
        '  store.ts',
        '',
        'Re-run with --update to overwrite only the files you have not changed since they were',
        'generated, with --force to overwrite them all, or use -o <dir> to generate into a new directory.',
        'Tip: commit the generated files before overwriting so you can diff your changes.',
      ].join('\n'),
    );
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should not write any file when --dry-run is given', () => {
    const outputDir = join(testDir, 'dry-run-output');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['generate', 'hono', '-o', outputDir, '--dry-run']);
    expect(process.exitCode).toBe(undefined);
    expect(existsSync(outputDir)).toBe(false);
    vi.restoreAllMocks();
  });

  it('should refuse setup as well when the output directory already contains generated files', () => {
    const outputDir = join(testDir, 'oidc-provider');
    const srcDir = join(testDir, 'src');
    const entryFile = join(srcDir, 'index.ts');
    mkdirSync(srcDir, { recursive: true });
    writeFileSync(
      entryFile,
      "import { Hono } from 'hono';\n// <!-- OIDC_IMPORT_PLACEHOLDER -->\nconst app = new Hono();\n// <!-- OIDC_SETUP_PLACEHOLDER -->\n",
    );
    vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    vi.restoreAllMocks();
    const afterFirstRun = readFileSync(entryFile, 'utf-8');
    // Every file of the first run is in the way of the second, except the
    // manifest, which is rewritten on every run.
    const generatedCount = readdirSync(outputDir, { recursive: true })
      .map(String)
      .filter((path) => statSync(join(outputDir, path)).isFile() && path !== '.maronn-openid-connect.json').length;

    vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    run(['setup', 'hono', '-o', outputDir, '-e', entryFile]);
    expect(process.exitCode).toBe(1);
    expect(errorSpy.mock.calls.map((c) => String(c[0]))[0]).toBe(
      `Error: ${generatedCount} file(s) already exist in ${outputDir}:`,
    );
    expect(readFileSync(entryFile, 'utf-8')).toBe(afterFirstRun);
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('should list --force, --update and --dry-run in help output', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['--help']);
    const output = consoleSpy.mock.calls.map((c) => c[0]).join('\n');
    expect(output).toContain('--force');
    expect(output).toContain('--update');
    expect(output).toContain('--dry-run');
    consoleSpy.mockRestore();
  });

  // --update overwrites only the files the user has not changed since they were generated
  // (by the hashes in .maronn-openid-connect.json), and keeps and lists the ones they changed.
  // --enable dpop changes 7 files of the Hono output (the authorization, token and UserInfo
  // endpoints and features/enabled.ts) and adds features/dpop/.
  describe('--update', () => {
    const MANIFEST = '.maronn-openid-connect.json';
    const MINE = '// my token endpoint\n';
    const CHANGED = 'endpoints/token/endpoint.ts';

    /** Run generate hono into the directory with the flags, and return what it printed. */
    function generateHono(dir: string, ...flags: string[]): string {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', dir, ...flags]);
      const output = [...log.mock.calls, ...error.mock.calls].map((call) => String(call[0])).join('\n');
      log.mockRestore();
      error.mockRestore();
      return output;
    }

    function read(dir: string, path: string): string {
      return readFileSync(join(dir, path), 'utf8');
    }

    function filesOf(dir: string): string[] {
      return readdirSync(dir, { recursive: true })
        .map(String)
        .filter((path) => statSync(join(dir, path)).isFile())
        .sort();
    }

    /** The paths printed under the heading of the files the user changed. */
    function listedAsChanged(output: string): string[] {
      const lines = output.split('\n');
      const heading = lines.findIndex((line) => / file\(s\) you changed were not overwritten:$/.test(line));
      if (heading === -1) return [];
      const listed: string[] = [];
      for (const line of lines.slice(heading + 1)) {
        if (!line.startsWith('  ')) break;
        listed.push(line.trim());
      }
      return listed.sort();
    }

    let dir: string;
    let wanted: string;

    beforeEach(() => {
      dir = join(testDir, 'oidc-provider');
      wanted = join(testDir, 'wanted');
      generateHono(dir);
      generateHono(wanted, '--enable', 'dpop');
    });

    it('should overwrite the files the user has not changed, and keep and list the one they changed', () => {
      writeFileSync(join(dir, CHANGED), MINE);
      const output = generateHono(dir, '--update', '--enable', 'dpop');
      expect(process.exitCode).toBe(undefined);
      expect(read(dir, CHANGED)).toBe(MINE);
      expect(filesOf(dir)).toEqual(filesOf(wanted));
      expect(filesOf(wanted).filter((path) => read(dir, path) !== read(wanted, path))).toEqual([CHANGED]);
      expect(output).toContain('Updated: endpoints/token/pipeline.ts');
      expect(output).toContain('Created: features/dpop/proof.ts');
      expect(output).not.toContain(`Updated: ${CHANGED}`);
      expect(listedAsChanged(output)).toEqual([CHANGED]);
    });

    it('should record what this version generates, so the changed file stays kept until it is deleted', () => {
      writeFileSync(join(dir, CHANGED), MINE);
      generateHono(dir, '--update', '--enable', 'dpop');
      // The hash recorded for the kept file is that of the generated version, not of the user's.
      expect(read(dir, MANIFEST)).toBe(read(wanted, MANIFEST));
      const again = generateHono(dir, '--update', '--enable', 'dpop');
      expect(read(dir, CHANGED)).toBe(MINE);
      expect(listedAsChanged(again)).toEqual([CHANGED]);
      rmSync(join(dir, CHANGED));
      const output = generateHono(dir, '--update', '--enable', 'dpop');
      expect(read(dir, CHANGED)).toBe(read(wanted, CHANGED));
      expect(output).toContain(`Created: ${CHANGED}`);
      expect(listedAsChanged(output)).toEqual([]);
    });

    it('should keep the files that differ from this generation when the manifest records no hash for them', () => {
      rmSync(join(dir, MANIFEST));
      const before = Object.fromEntries(filesOf(dir).map((path) => [path, read(dir, path)]));
      const output = generateHono(dir, '--update', '--enable', 'dpop');
      const differing = Object.keys(before).filter((path) => before[path] !== read(wanted, path));
      expect(differing).toHaveLength(9);
      for (const path of differing) expect(read(dir, path), path).toBe(before[path]);
      // Without a hash, steps.config.ts counts as the user's own file, which is kept like db/instance.ts.
      expect(listedAsChanged(output)).toEqual(differing.filter((path) => path !== 'steps.config.ts'));
      expect(output).toContain('Kept: steps.config.ts (yours; never overwritten)');
      expect(read(dir, 'features/dpop/proof.ts')).toBe(read(wanted, 'features/dpop/proof.ts'));
    });

    it('should take a file whose line endings alone became CRLF for one the user has not changed', () => {
      const path = 'features/enabled.ts';
      writeFileSync(join(dir, path), read(dir, path).replace(/\n/g, '\r\n'));
      const output = generateHono(dir, '--update', '--enable', 'dpop');
      expect(read(dir, path)).toBe(read(wanted, path));
      expect(output).toContain(`Updated: ${path}`);
    });

    it('should print what --update would do with --dry-run and write nothing', () => {
      writeFileSync(join(dir, CHANGED), MINE);
      const before = Object.fromEntries(filesOf(dir).map((path) => [path, read(dir, path)]));
      const output = generateHono(dir, '--update', '--dry-run', '--enable', 'dpop');
      expect(Object.fromEntries(filesOf(dir).map((path) => [path, read(dir, path)]))).toEqual(before);
      expect(output).toContain('Would update: endpoints/token/pipeline.ts');
      expect(output).toContain(`Would keep: ${CHANGED} (changed since it was generated; not overwritten)`);
      expect(output).toContain('Would create: features/dpop/proof.ts');
    });

    // A file a version renamed (apply.ts → hono.ts) imports what is gone, so it can stop the project from compiling.
    it('should list the files it no longer generates, and leave them in place', () => {
      const output = generateHono(dir, '--update', '--disable', 'introspection');
      const leftovers = filesOf(dir).filter((path) => path.startsWith('features/introspection/'));
      expect(leftovers).not.toEqual([]);
      const listed = `${leftovers.length} file(s) of an earlier run are not part of the output any more, by this version or by your options:\n${leftovers.map((path) => `  ${path}`).join('\n')}\n`;
      expect(output).toContain(listed);
      // They still stop the project from compiling, so they are listed until the user deletes them.
      expect(generateHono(dir, '--update', '--disable', 'introspection')).toContain(listed);
      expect(generateHono(dir, '--force', '--disable', 'introspection')).toContain(listed);
      rmSync(join(dir, 'features', 'introspection'), { recursive: true });
      expect(generateHono(dir, '--update', '--disable', 'introspection')).not.toContain('not part of the output any more');
    });

    // The entry file of the project imports applyOidc() from the file that is gone.
    it('should say where applyOidc() is now when apply.ts of an earlier version is left', () => {
      const manifest = JSON.parse(read(dir, MANIFEST));
      writeFileSync(join(dir, 'apply.ts'), '');
      manifest.files['apply.ts'] = '0';
      writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest));

      expect(generateHono(dir, '--update')).toContain(
        'applyOidc() is in hono.ts now, no longer in apply.ts: import it from there in the file that starts your app.',
      );
    });

    it('should bring back the unchanged files of a feature that is enabled again', () => {
      const path = 'features/introspection/feature.ts';
      const before = read(dir, path);
      generateHono(dir, '--update', '--disable', 'introspection');
      const output = generateHono(dir, '--update');
      expect(listedAsChanged(output)).toEqual([]);
      expect(read(dir, path)).toBe(before);
    });

    it('should not list a file it no longer generates that the user has deleted', () => {
      rmSync(join(dir, 'features', 'introspection'), { recursive: true });
      expect(generateHono(dir, '--update', '--disable', 'introspection')).not.toContain('not part of the output any more');
    });

    // The manifest is in the project, so a change someone else made to it must not name a file of the machine to delete.
    it('should not list a recorded path outside the output directory', () => {
      writeFileSync(join(testDir, 'outside.txt'), 'mine');
      const manifest = JSON.parse(read(dir, MANIFEST));
      writeFileSync(join(dir, 'old.ts'), '');
      for (const path of ['../outside.txt', '..', '.', 'old.ts']) manifest.files[path] = '0';
      writeFileSync(join(dir, MANIFEST), JSON.stringify(manifest));

      const output = generateHono(dir, '--update', '--dry-run');

      expect(output.match(/Would leave: \S+/g)).toEqual(['Would leave: old.ts']);
    });

    it('should print the files a generation would leave in place with --dry-run', () => {
      const planned = 'Would leave: features/introspection/feature.ts (not part of the output any more; delete it yourself)';
      expect(generateHono(dir, '--update', '--dry-run', '--disable', 'introspection')).toContain(planned);
      expect(generateHono(dir, '--force', '--dry-run', '--disable', 'introspection')).toContain(planned);
    });

    it('should refuse --update with --force and write nothing', () => {
      const fresh = join(testDir, 'fresh');
      const output = generateHono(fresh, '--update', '--force');
      expect(process.exitCode).toBe(1);
      expect(existsSync(fresh)).toBe(false);
      expect(output).toContain('Error: --update cannot be combined with --force');
    });
  });

  // .maronn-openid-connect.json records the SHA-256 of every file the CLI wrote
  // (files), so a later generation can tell the files the user changed from the
  // ones they did not.
  describe('the hashes in the manifest', () => {
    const MANIFEST = '.maronn-openid-connect.json';

    function recordedHashes(dir: string): [string, string][] {
      return Object.entries(JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')).files);
    }

    /** Every file on disk but the manifest, with the SHA-256 of its bytes, sorted by path. */
    function hashesOnDisk(dir: string): [string, string][] {
      return readdirSync(dir, { recursive: true })
        .map(String)
        .filter((path) => path !== MANIFEST && statSync(join(dir, path)).isFile())
        .sort()
        .map((path) => [path, createHash('sha256').update(readFileSync(join(dir, path))).digest('hex')]);
    }

    it.each(['hono', 'express', 'fastify', 'nextjs'])(
      'should record the SHA-256 of every file it wrote for %s, sorted by path',
      (framework) => {
        const dir = join(testDir, framework);
        vi.spyOn(console, 'log').mockImplementation(() => {});
        // --fapi2 rewrites files after they are generated: the hashes are of what was written.
        run(['generate', framework, '--fapi2', '-o', dir]);
        expect(recordedHashes(dir)).toEqual(hashesOnDisk(dir));
      },
    );

    it('should leave out db/instance.ts, which the CLI never overwrites', () => {
      const dir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '--db', 'sql', '-o', dir]);
      expect(existsSync(join(dir, 'db', 'instance.ts'))).toBe(true);
      expect(recordedHashes(dir)).toEqual(hashesOnDisk(dir).filter(([path]) => path !== 'db/instance.ts'));
    });
  });

  // db/instance.ts is where the user writes the database instance, so the CLI
  // creates it only once and never overwrites it.
  // EXTENSION (RFC 7591): the CLI-side surface of --enable
  // dynamic-client-registration — option parsing and the install guidance.
  // The generated OP's behavior is covered by tests/e2e, not here.
  describe('--enable dynamic-client-registration', () => {
    it('should accept the feature name and generate without errors', () => {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--enable', 'dynamic-client-registration']);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(undefined);
      vi.restoreAllMocks();
    });

    it('should generate registration without an extra package', () => {
      const outputDir = join(testDir, 'oidc-provider');
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--enable', 'dynamic-client-registration']);
      const output = logSpy.mock.calls.map((call) => call[0]).join('\n');
      expect(output).toContain('Install dependencies: pnpm add hono\n');
      expect(output).not.toContain('@maronn-openid-connect/experimental');
      vi.restoreAllMocks();
    });

    it('should keep the install guidance without the experimental package when not selected', () => {
      const outputDir = join(testDir, 'oidc-provider');
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir]);
      const output = logSpy.mock.calls.map((call) => call[0]).join('\n');
      expect(output).toContain('Install dependencies: pnpm add hono\n');
      expect(output).not.toContain('@maronn-openid-connect/experimental');
      vi.restoreAllMocks();
    });
  });

  // EXTENSION (RFC 9449): the files --enable dpop writes, and the default output without them.
  describe('--enable dpop', () => {
    function generatedInto(args: string[]): string {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', ...args, '-o', outputDir]);
      vi.restoreAllMocks();
      return outputDir;
    }

    it('should generate the DPoP proof checks into features/dpop/ and list dpop last in features/enabled.ts', () => {
      const outputDir = generatedInto(['hono', '--enable', 'dpop']);
      const enabled = readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8');

      expect(['feature.ts', 'config.ts', 'proof.ts'].filter((file) => !existsSync(join(outputDir, 'features', 'dpop', file)))).toEqual([]);
      expect(enabled).toContain("import { dpop } from './dpop/feature.js';\n");
      expect(enabled.endsWith('  dpop,\n];\n')).toBe(true);
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.dpop).toBe(true);
    });

    it('should generate the DPoP proof checks into _oidc-provider/features/dpop/ and list dpop last in features/enabled.ts for Next.js', () => {
      const outputDir = generatedInto(['nextjs', '--enable', 'dpop']);
      const providerDir = join(outputDir, '_oidc-provider');
      const list = readFileSync(join(providerDir, 'features', 'enabled.ts'), 'utf-8');

      expect(['feature.ts', 'config.ts', 'proof.ts'].filter((file) => !existsSync(join(providerDir, 'features', 'dpop', file)))).toEqual([]);
      expect(list).toContain("import { dpop } from './dpop/feature';\n");
      expect(list.endsWith('  dpop,\n];\n')).toBe(true);
    });

    it('should leave features/dpop/ and dpop out of the feature list by default', () => {
      const outputDir = generatedInto(['hono']);

      expect(existsSync(join(outputDir, 'features', 'dpop'))).toBe(false);
      expect(readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8')).not.toContain('dpop');
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.dpop).toBe(false);
    });

    it('should leave _oidc-provider/features/dpop/ and dpop out of the feature list by default for Next.js', () => {
      const providerDir = join(generatedInto(['nextjs']), '_oidc-provider');

      expect(existsSync(join(providerDir, 'features', 'dpop'))).toBe(false);
      expect(readFileSync(join(providerDir, 'features', 'enabled.ts'), 'utf-8')).not.toContain('dpop');
    });
  });

  // EXTENSION (RFC 8705): the files --enable mtls writes, and the default output without them.
  describe('--enable mtls', () => {
    function generatedInto(args: string[]): string {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', ...args, '-o', outputDir]);
      vi.restoreAllMocks();
      return outputDir;
    }

    it('should generate the certificate checks into features/mtls/, call their steps and list mtls last in features/enabled.ts', () => {
      const outputDir = generatedInto(['hono', '--enable', 'mtls']);
      const enabled = readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8');
      const tokenPipeline = readFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');
      const userinfoPipeline = readFileSync(join(outputDir, 'endpoints', 'userinfo', 'pipeline.ts'), 'utf-8');

      expect(
        ['feature.ts', 'config.ts', 'certificate.ts', 'binding.ts', 'client-auth.ts', 'subject.ts', 'x509.ts'].filter(
          (file) => !existsSync(join(outputDir, 'features', 'mtls', file)),
        ),
      ).toEqual([]);
      expect(enabled).toContain("import { mtls } from './mtls/feature.js';\n");
      expect(enabled.endsWith('  mtls,\n];\n')).toBe(true);
      expect(tokenPipeline).toContain('const certificateTokenBinding = await bindClientCertificate(mtlsRequestOf(request), tokenClient);');
      expect(tokenPipeline).toContain('await validateCertificateGrantBinding(deps, mtlsRequestOf(request), params, authenticatedClientId);');
      expect(userinfoPipeline).toContain('await verifyCertificateBoundUserInfoAccess(tokenInfo, mtlsRequestOf(request));');
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.mtls).toBe(true);
    });

    it('should generate the certificate checks into _oidc-provider/features/mtls/ and call their steps for Next.js', () => {
      const outputDir = generatedInto(['nextjs', '--enable', 'mtls']);
      const providerDir = join(outputDir, '_oidc-provider');
      const list = readFileSync(join(providerDir, 'features', 'enabled.ts'), 'utf-8');

      expect(
        ['feature.ts', 'config.ts', 'certificate.ts', 'binding.ts', 'client-auth.ts', 'subject.ts', 'x509.ts'].filter(
          (file) => !existsSync(join(providerDir, 'features', 'mtls', file)),
        ),
      ).toEqual([]);
      expect(list).toContain("import { mtls } from './mtls/feature';\n");
      const tokenPipeline = readFileSync(join(providerDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');
      expect(tokenPipeline).toContain('const certificateTokenBinding = await bindClientCertificate(mtlsRequestOf(request), tokenClient);');
      expect(tokenPipeline).toContain('await validateCertificateGrantBinding(deps, mtlsRequestOf(request), params, authenticatedClientId);');
    });

    // Without the features that bind tokens their steps leave no binding, and the tokens are Bearer tokens.
    it('should leave features/mtls/ and its steps out by default, and decide the token binding from no binding', () => {
      const outputDir = generatedInto(['hono']);
      const tokenPipeline = readFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');

      expect(existsSync(join(outputDir, 'features', 'mtls'))).toBe(false);
      expect(readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8')).not.toContain('mtls');
      expect(tokenPipeline).not.toContain('bindClientCertificate');
      expect(tokenPipeline).not.toContain('validateCertificateGrantBinding');
      expect(tokenPipeline).not.toContain('authenticateMtlsTokenClient');
      expect(tokenPipeline).toContain('const certificateTokenBinding = undefined;');
      expect(tokenPipeline).toContain('const dpopTokenBinding = undefined;');
      expect(tokenPipeline).toContain('const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);');
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.mtls).toBe(false);
    });

    // RFC 8705 §2: the step that authenticates a client by its certificate hands its result to client authentication.
    it('should authenticate the client by its certificate before client authentication at every endpoint that authenticates clients', () => {
      const outputDir = generatedInto([
        'hono',
        '--enable',
        'mtls',
        '--enable',
        'par',
        '--enable',
        'device-authorization-grant',
        '--enable',
        'ciba',
      ]);
      const pipelineOf = (...path: string[]): string => readFileSync(join(outputDir, ...path, 'pipeline.ts'), 'utf-8');
      const pipelines = {
        token: pipelineOf('endpoints', 'token'),
        par: pipelineOf('features', 'par', 'endpoints', 'par'),
        introspection: pipelineOf('features', 'introspection', 'endpoints', 'introspection'),
        revocation: pipelineOf('features', 'revocation', 'endpoints', 'revocation'),
        deviceAuthorization: pipelineOf('features', 'device-authorization-grant', 'endpoints', 'device-authorization'),
        backchannelAuthentication: pipelineOf('features', 'ciba', 'endpoints', 'backchannel-authentication'),
      };

      expect(pipelines.token).toContain('const mutualTls = await authenticateMtlsTokenClient(deps, mtlsRequestOf(request), params);');
      expect(pipelines.token).toContain('await authenticateTokenClient(deps, params, authorization, mutualTls);');
      expect(pipelines.par).toContain('const mutualTls = await authenticateMtlsPushingClient(deps, mtlsRequestOf(request), params);');
      expect(pipelines.introspection).toContain('const mutualTls = await authenticateMtlsIntrospectionClient(deps, mtlsRequestOf(request), params);');
      expect(pipelines.revocation).toContain('const mutualTls = await authenticateMtlsRevocationClient(deps, mtlsRequestOf(request), params);');
      expect(pipelines.deviceAuthorization).toContain('const mutualTls = await authenticateMtlsDeviceClient(deps, mtlsRequestOf(request), params);');
      expect(pipelines.backchannelAuthentication).toContain('const mutualTls = await authenticateMtlsCibaClient(deps, mtlsRequestOf(request), params);');
    });

    it('should authenticate the client by its certificate before client authentication in the token pipeline for Next.js', () => {
      const outputDir = generatedInto(['nextjs', '--enable', 'mtls']);
      const tokenPipeline = readFileSync(join(outputDir, '_oidc-provider', 'endpoints', 'token', 'pipeline.ts'), 'utf-8');

      expect(tokenPipeline).toContain('const mutualTls = await authenticateMtlsTokenClient(deps, mtlsRequestOf(request), params);');
      expect(tokenPipeline).toContain('await authenticateTokenClient(deps, params, authorization, mutualTls);');
    });

    // Without mtls no certificate authenticates a client: client authentication gets no result of mutual TLS.
    it('should hand client authentication no result of mutual TLS by default', () => {
      const outputDir = generatedInto(['hono', '--enable', 'par']);
      const tokenPipeline = readFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');
      const parPipeline = readFileSync(join(outputDir, 'features', 'par', 'endpoints', 'par', 'pipeline.ts'), 'utf-8');

      expect(tokenPipeline).toContain('const mutualTls = undefined;');
      expect(tokenPipeline).toContain('await authenticateTokenClient(deps, params, authorization, mutualTls);');
      expect(parPipeline).toContain('const mutualTls = undefined;');
      expect(parPipeline).not.toContain('mtlsRequestOf');
    });

    // With both, the certificate of a registered client decides the binding before the DPoP proof.
    it('should run the steps of mtls before the one of dpop when both are enabled', () => {
      const outputDir = generatedInto(['hono', '--enable', 'dpop', '--enable', 'mtls']);
      const tokenPipeline = readFileSync(join(outputDir, 'endpoints', 'token', 'pipeline.ts'), 'utf-8');

      // A refresh token bound to a certificate is refused before the request of a certificate-bound client is checked.
      expect(tokenPipeline.match(/\b(?:authenticateTokenClient|validateCertificateGrantBinding|bindClientCertificate|verifyDpopTokenRequest)(?=\()/g)).toEqual([
        'authenticateTokenClient',
        'validateCertificateGrantBinding',
        'bindClientCertificate',
        'verifyDpopTokenRequest',
      ]);
      expect(tokenPipeline).toContain('const tokenBinding = requireSenderConstraint(deps, certificateTokenBinding ?? dpopTokenBinding);');
    });
  });

  // RFC 8414: a stable feature, generated by default and left out with --disable.
  describe('oauth-authorization-server-metadata', () => {
    function generatedInto(args: string[]): string {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', ...args, '-o', outputDir]);
      vi.restoreAllMocks();
      return outputDir;
    }

    it('should generate the authorization server metadata endpoint by default', () => {
      const outputDir = generatedInto(['hono']);

      expect(existsSync(join(outputDir, 'features', 'oauth-authorization-server-metadata', 'endpoints', 'authorization-server-metadata', 'pipeline.ts'))).toBe(true);
      expect(readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8')).toContain('  oauthAuthorizationServerMetadata,\n');
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.oauthAuthorizationServerMetadata).toBe(true);
    });

    it('should generate the Route Handler in its route group by default for Next.js', () => {
      const outputDir = generatedInto(['nextjs']);

      expect(existsSync(join(outputDir, '(oauth-authorization-server-metadata)', '.well-known', 'oauth-authorization-server', 'route.ts'))).toBe(true);
      expect(readFileSync(join(outputDir, '_oidc-provider', 'features', 'enabled.ts'), 'utf-8')).toContain('  oauthAuthorizationServerMetadata,\n');
    });

    it('should leave the endpoint and the feature out with --disable', () => {
      const outputDir = generatedInto(['hono', '--disable', 'oauth-authorization-server-metadata']);

      expect(existsSync(join(outputDir, 'features', 'oauth-authorization-server-metadata'))).toBe(false);
      expect(readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8')).not.toContain('oauthAuthorizationServerMetadata');
      expect(JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8')).features.oauthAuthorizationServerMetadata).toBe(false);
    });

    it('should leave the route group and the feature out with --disable for Next.js', () => {
      const outputDir = generatedInto(['nextjs', '--disable', 'oauth-authorization-server-metadata']);

      expect(existsSync(join(outputDir, '(oauth-authorization-server-metadata)'))).toBe(false);
      expect(existsSync(join(outputDir, '_oidc-provider', 'features', 'oauth-authorization-server-metadata'))).toBe(false);
      expect(readFileSync(join(outputDir, '_oidc-provider', 'features', 'enabled.ts'), 'utf-8')).not.toContain('oauthAuthorizationServerMetadata');
    });
  });

  // Back-Channel Logout 1.0, Front-Channel Logout 1.0 and Session Management 1.0: the files each logout feature
  // writes beside rp-initiated-logout, which they require, and the output of rp-initiated-logout without them.
  describe('--enable backchannel-logout, frontchannel-logout and session-management', () => {
    function generatedInto(args: string[]): string {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', ...args, '-o', outputDir]);
      vi.restoreAllMocks();
      return outputDir;
    }

    /** The id of each logout feature and its name in features/enabled.ts and the manifest. */
    const LOGOUT_FEATURES = [
      ['backchannel-logout', 'backchannelLogout'],
      ['frontchannel-logout', 'frontchannelLogout'],
      ['session-management', 'sessionManagement'],
    ] as const;

    it.each(LOGOUT_FEATURES)('should generate features/%s/ alone and list %s in features/enabled.ts with rp-initiated-logout', (id, name) => {
      const outputDir = generatedInto(['hono', '--enable', `rp-initiated-logout,${id}`]);
      const enabled = readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8');
      const manifest = JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8'));

      expect(existsSync(join(outputDir, 'features', id, 'feature.ts'))).toBe(true);
      expect(LOGOUT_FEATURES.filter(([other]) => existsSync(join(outputDir, 'features', other))).map(([other]) => other)).toEqual([id]);
      expect(enabled).toContain(`import { ${name} } from './${id}/feature.js';\n`);
      expect(enabled.endsWith(`  rpInitiatedLogout,\n  ${name},\n];\n`)).toBe(true);
      expect(manifest.features[name]).toBe(true);
    });

    it.each(LOGOUT_FEATURES)('should generate _oidc-provider/features/%s/ alone and list %s in features/enabled.ts with rp-initiated-logout for Next.js', (id, name) => {
      const outputDir = generatedInto(['nextjs', '--enable', `rp-initiated-logout,${id}`]);
      const providerDir = join(outputDir, '_oidc-provider');

      expect(existsSync(join(providerDir, 'features', id, 'feature.ts'))).toBe(true);
      expect(LOGOUT_FEATURES.filter(([other]) => existsSync(join(providerDir, 'features', other))).map(([other]) => other)).toEqual([id]);
      expect(readFileSync(join(providerDir, 'features', 'enabled.ts'), 'utf-8')).toContain(`import { ${name} } from './${id}/feature';\n`);
      expect(existsSync(join(outputDir, '(session-management)'))).toBe(id === 'session-management');
    });

    // Session Management 1.0 §3.2: the check_session_iframe, and the check of the origin of a message its script asks for.
    it('should generate the Route Handlers of the check_session_iframe in the (session-management) route group for Next.js', () => {
      const outputDir = generatedInto(['nextjs', '--enable', 'rp-initiated-logout,session-management']);

      expect(
        ['session/check/route.ts', 'session/check/origin/route.ts'].filter(
          (file) => !existsSync(join(outputDir, '(session-management)', file)),
        ),
      ).toEqual([]);
    });

    it('should generate none of them, and list none of them, with rp-initiated-logout alone', () => {
      const outputDir = generatedInto(['hono', '--enable', 'rp-initiated-logout']);
      const enabled = readFileSync(join(outputDir, 'features', 'enabled.ts'), 'utf-8');
      const manifest = JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8'));

      expect(existsSync(join(outputDir, 'features', 'rp-initiated-logout', 'feature.ts'))).toBe(true);
      expect(LOGOUT_FEATURES.filter(([id]) => existsSync(join(outputDir, 'features', id)))).toEqual([]);
      expect(LOGOUT_FEATURES.filter(([, name]) => enabled.includes(name))).toEqual([]);
      expect(LOGOUT_FEATURES.filter(([, name]) => manifest.features[name] !== false)).toEqual([]);
    });

    it('should generate none of them, and no (session-management) route group, with rp-initiated-logout alone for Next.js', () => {
      const outputDir = generatedInto(['nextjs', '--enable', 'rp-initiated-logout']);
      const providerDir = join(outputDir, '_oidc-provider');
      const enabled = readFileSync(join(providerDir, 'features', 'enabled.ts'), 'utf-8');

      expect(existsSync(join(outputDir, '(rp-initiated-logout)', 'logout', 'route.ts'))).toBe(true);
      expect(existsSync(join(outputDir, '(session-management)'))).toBe(false);
      expect(LOGOUT_FEATURES.filter(([id]) => existsSync(join(providerDir, 'features', id)))).toEqual([]);
      expect(LOGOUT_FEATURES.filter(([, name]) => enabled.includes(name))).toEqual([]);
    });
  });

  describe('install guidance', () => {
    function guidanceOf(args: string[]): string {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', ...args, '-o', join(testDir, 'oidc-provider')]);
      const output = logSpy.mock.calls.map((call) => String(call[0])).join('\n');
      vi.restoreAllMocks();
      return output;
    }

    // The screens of the Express and Fastify output are hono/jsx, as in the Hono output.
    it('should add hono to the install guidance of the Express output', () => {
      expect(guidanceOf(['express'])).toContain(
        'Install dependencies: pnpm add express hono && pnpm add -D @types/express\n',
      );
    });

    it('should add hono to the install guidance of the Fastify output', () => {
      expect(guidanceOf(['fastify'])).toContain('Install dependencies: pnpm add fastify hono\n');
    });

    // core is generated into the output (core/; _oidc-provider/core/ for Next.js), so no command installs it.
    it.each(['hono', 'express', 'fastify', 'nextjs'])('should not tell to install core for %s', (framework) => {
      const output = guidanceOf([framework]);
      expect([output.includes('Install dependencies: '), output.includes('@maronn-openid-connect/core')]).toEqual([true, false]);
    });

    it('should tell the Next.js output to install only its development packages without a feature that needs a package', () => {
      expect(guidanceOf(['nextjs'])).toContain('Install dependencies: pnpm add -D next react react-dom\n');
    });

    it('should install the packages of the enabled features before the development packages of the Next.js output', () => {
      expect(guidanceOf(['nextjs', '--enable', 'device-authorization-grant'])).toContain(
        'Install dependencies: pnpm add @maronn-openid-connect/experimental && pnpm add -D next react react-dom\n',
      );
    });

    it('should tell the JSX settings for the Express output', () => {
      expect(guidanceOf(['express'])).toContain('"jsx": "react-jsx", "jsxImportSource": "hono/jsx"');
    });

    // The generated google-login feature imports google-auth-library itself.
    it('should add the packages of google-login to the install guidance', () => {
      expect(guidanceOf(['hono', '--enable', 'google-login'])).toContain(
        'Install dependencies: pnpm add hono @maronn-openid-connect/google-login google-auth-library\n',
      );
    });

    // The generated dpop feature imports no package to install.
    it('should add no package to the install guidance for dpop', () => {
      expect(guidanceOf(['hono', '--enable', 'dpop'])).toContain(
        'Install dependencies: pnpm add hono\n',
      );
    });

    it('should tell that the DPoP proof checks are generated into features/dpop/, and where for Next.js', () => {
      expect(guidanceOf(['hono', '--enable', 'dpop']).replace(/\s+/g, ' ')).toContain(
        'dpop: the DPoP proof checks are generated into features/dpop/ (_oidc-provider/features/dpop/ for Next.js), with no package to install, so change the policy there.',
      );
    });

    // RFC 9449 §5: the token endpoint binds the access token of a request with a DPoP proof, and the
    // refresh token of a public client; §10 / §10.1: dpop_jkt, or the DPoP proof of a pushed request,
    // binds the code; §7.1 / §7.2: UserInfo takes a bound access token with the DPoP scheme only.
    it('should tell how a client gets DPoP-bound tokens and codes, also through PAR, that a client registered with dpop_bound_access_tokens, also through POST /register, must send a proof, and how UserInfo takes them when dpop is enabled', () => {
      expect(guidanceOf(['hono', '--enable', 'dpop']).replace(/\s+/g, ' ')).toContain(
        'A client opts in by sending a DPoP proof in the DPoP header of its token requests: the access token is then bound to its key (token_type DPoP), and so is the refresh token of a public client, which then needs a proof of the same key each time it is used; without one the tokens stay Bearer. A client registered with dpopBoundAccessTokens: true (dpop_bound_access_tokens, which POST /register of dynamic-client-registration also registers, false when omitted) must send one with every token request. An authorization request with dpop_jkt (the JWK Thumbprint of a key) binds its code to that key, so the code is exchanged only with a proof of that key; with par, a pushed authorization request with a DPoP proof in its DPoP header binds its code to the key of that proof too. The UserInfo endpoint takes a bound access token only with the DPoP scheme (Authorization: DPoP) and a proof of the same key, and rejects it as a Bearer token.',
      );
    });

    // RFC 9449 §8 / §9: the authorization server and the protected resource require their nonces where the
    // settings say so, made with a secret every instance shares; a DPoP header that is not one value and a
    // secret that is too short get no nonce.
    it('should tell how to make the token, PAR and UserInfo endpoints require DPoP nonces, which responses carry none, and where the secret of the nonces comes from, when dpop is enabled', () => {
      expect(guidanceOf(['hono', '--enable', 'dpop']).replace(/\s+/g, ' ')).toContain(
        'With dpopNonceRequiredAtAuthorizationServer: true (OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1 for Next.js), the token and PAR endpoints put a nonce in DPoP-Nonce on their responses, after parsing, to a request whose DPoP header is one non-empty value without whitespace, and reject a proof without a nonce they recently gave (use_dpop_nonce). With dpopNonceRequiredAtResourceServer: true (OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1 for Next.js), the UserInfo endpoint gives requests with the DPoP scheme a nonce of its own in DPoP-Nonce and rejects a proof without a nonce it recently gave (401 use_dpop_nonce). Give every instance the same secret of at least 32 bytes (the dpopNonceSecret option of applyOidc(); OIDC_DPOP_NONCE_SECRET for Next.js): without one, an instance accepts only its own nonces, and a shorter one turns every response that would carry a nonce into a 500 without one.',
      );
    });

    // The Google guidance belongs to google-login alone, not to every extension.
    it('should not print the Sign in with Google guidance when only dpop is enabled', () => {
      expect(guidanceOf(['hono', '--enable', 'dpop'])).not.toContain('config.googleLogin.clientId');
    });

    it('should print the guidance of each enabled extension', () => {
      const output = guidanceOf(['hono', '--enable', 'google-login', '--enable', 'dpop']);
      expect([output.includes('config.googleLogin.clientId'), output.includes('dpop: the DPoP proof checks are generated')]).toEqual([
        true,
        true,
      ]);
    });

    it('should add the experimental package once for several experimental features', () => {
      expect(guidanceOf(['hono', '--enable', 'token-exchange,id-jag', '--enable', 'device-authorization-grant'])).toContain(
        'Install dependencies: pnpm add hono @maronn-openid-connect/experimental\n',
      );
    });

    it('should tell the Next.js output to register its clients in _oidc-provider/db', () => {
      expect(guidanceOf(['nextjs'])).toContain(
        'Register your clients and users with registerClient() and registerUser() of _oidc-provider/db (instrumentation.ts runs once when the server starts)',
      );
    });

    it('should not point the Next.js output at OIDC_CLIENTS_JSON, which it no longer reads', () => {
      expect(guidanceOf(['nextjs'])).not.toContain('OIDC_CLIENTS_JSON');
    });

    // The --db kv instance.ts of the Next.js output runs as generated.
    it('should name the stores the Next.js key-value instance runs on', () => {
      expect(guidanceOf(['nextjs', '--db', 'kv'])).toContain(
        '_oidc-provider/db/instance.ts runs on Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set, and on node:sqlite (.data/oidc.sqlite) otherwise',
      );
    });

    it('should not name a store contract the generated code does not have', () => {
      expect(guidanceOf(['hono'])).not.toContain('JsonStoreBackend');
    });

    // The generated OP starts with no client and no user registered.
    it('should tell the Hono output to register its clients and users in db/', () => {
      expect(guidanceOf(['hono'])).toContain(
        'Register your clients and users with registerClient() and registerUser() of db/ (registerDevelopmentUsers() of development.ts adds testuser and otheruser)',
      );
    });

    it('should not point the Hono output at clients of config.ts, which has none', () => {
      expect(guidanceOf(['hono'])).not.toContain('config.ts defaults');
    });
  });

  describe('--help', () => {
    function helpText(): string {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['--help']);
      const output = logSpy.mock.calls.map((call) => String(call[0])).join('\n');
      vi.restoreAllMocks();
      return output;
    }

    it('should describe the dpop extension and how to enable it', () => {
      expect(helpText()).toContain('  dpop: OAuth 2.0 DPoP (RFC 9449).');
      expect(helpText()).toContain('  --enable dpop\n');
    });

    // dpop has no package of its own: the help points at the generated code instead.
    it('should say that the dpop checks are generated into features/dpop/ with no package to install', () => {
      expect(helpText().replace(/\s+/g, ' ')).toContain(
        'Generates the checks of a DPoP proof into features/dpop/ (_oidc-provider/features/dpop/ for Next.js) with no package to install, so change the policy there;',
      );
    });

    it('should say that the token endpoint binds the access token and a public client\'s refresh token to the key of the DPoP proof, that a client registered with dpop_bound_access_tokens, also through POST /register, must send a proof, that dpop_jkt or the DPoP proof of a pushed request binds the code, and that UserInfo takes a bound token with the DPoP scheme only', () => {
      expect(helpText().replace(/\s+/g, ' ')).toContain(
        'The token endpoint checks the DPoP proof of a request and binds the access token to its key (token_type DPoP), and the refresh token of a public client too, which then needs a proof of the same key each time it is used; without a proof the tokens stay Bearer. A client registered with dpopBoundAccessTokens: true (dpop_bound_access_tokens, which POST /register of dynamic-client-registration also registers, false when omitted) must send a proof with every token request. An authorization request with dpop_jkt (the JWK Thumbprint of a key) binds its code to that key, so the code is exchanged only with a proof of that key; with par, a pushed authorization request with a DPoP proof in its DPoP header binds its code to the key of that proof too. The UserInfo endpoint takes a bound access token only with the DPoP scheme (Authorization: DPoP) and a proof of the same key, and rejects it as a Bearer token.',
      );
    });

    // RFC 9449 §8 / §9: the nonces of the authorization server and of the protected resource, which responses carry
    // none, and the secret every instance shares.
    it('should say that dpopNonceRequiredAtAuthorizationServer and dpopNonceRequiredAtResourceServer make the token, PAR and UserInfo endpoints require DPoP nonces, which responses carry none, made with a secret every instance shares', () => {
      expect(helpText().replace(/\s+/g, ' ')).toContain(
        'With dpopNonceRequiredAtAuthorizationServer: true (OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1 for Next.js), the token and PAR endpoints put a nonce in DPoP-Nonce on their responses, after parsing, to a request whose DPoP header is one non-empty value without whitespace, and reject a proof without a nonce they recently gave (use_dpop_nonce). With dpopNonceRequiredAtResourceServer: true (OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1 for Next.js), the UserInfo endpoint gives requests with the DPoP scheme a nonce of its own in DPoP-Nonce and rejects a proof without a nonce it recently gave (401 use_dpop_nonce). Give every instance the same secret of at least 32 bytes (the dpopNonceSecret option of applyOidc(); OIDC_DPOP_NONCE_SECRET for Next.js): without one, an instance accepts only its own nonces, and a shorter one turns every response that would carry a nonce into a 500 without one.',
      );
    });

    it('should list dpop among the extension features', () => {
      expect(helpText()).toContain('Extension features (disabled by default): google-login, dpop, mtls, par, jarm, ciba, jwt-introspection-response, dynamic-client-registration, rp-initiated-logout, backchannel-logout, frontchannel-logout, session-management\n');
    });

    // schema.sql and keys.ts carry the Sign in with Google records for every feature set.
    it('should say that the Sign in with Google records are generated without --enable google-login', () => {
      expect(helpText().replace(/\s+/g, ' ')).toContain(
        'the tables and keys of Sign in with Google are generated either way, and the OP writes them only with --enable google-login',
      );
    });
  });

  describe('--db', () => {
    const userInstance = "export function createDatabase() { return myDatabase; }\n";

    function writeUserInstance(outputDir: string): string {
      const instancePath = join(outputDir, 'db', 'instance.ts');
      mkdirSync(join(outputDir, 'db'), { recursive: true });
      writeFileSync(instancePath, userInstance);
      return instancePath;
    }

    it.each(['sql', 'kv'])(
      'should keep an existing db/instance.ts when generating with --db %s --force',
      (kind) => {
        const outputDir = join(testDir, 'oidc-provider');
        const instancePath = writeUserInstance(outputDir);
        vi.spyOn(console, 'log').mockImplementation(() => {});
        run(['generate', 'hono', '-o', outputDir, '--db', kind, '--force']);
        expect(readFileSync(instancePath, 'utf-8')).toBe(userInstance);
        expect(process.exitCode).toBe(undefined);
        vi.restoreAllMocks();
      },
    );

    it.each(['sql', 'kv'])(
      'should not refuse generation with --db %s when db/instance.ts is the only existing file',
      (kind) => {
        const outputDir = join(testDir, 'oidc-provider');
        const instancePath = writeUserInstance(outputDir);
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        run(['generate', 'hono', '-o', outputDir, '--db', kind]);
        expect(errorSpy).not.toHaveBeenCalled();
        expect(process.exitCode).toBe(undefined);
        expect(existsSync(join(outputDir, '.maronn-openid-connect.json'))).toBe(true);
        expect(readFileSync(instancePath, 'utf-8')).toBe(userInstance);
        vi.restoreAllMocks();
      },
    );

    it('should report the kept db/instance.ts in the generation log', () => {
      const outputDir = join(testDir, 'oidc-provider');
      writeUserInstance(outputDir);
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--db', 'sql']);
      expect(logSpy).toHaveBeenCalledWith('  Kept: db/instance.ts (yours; never overwritten)');
      vi.restoreAllMocks();
    });

    it('should report the kept db/instance.ts in the --dry-run plan', () => {
      const outputDir = join(testDir, 'oidc-provider');
      writeUserInstance(outputDir);
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--db', 'kv', '--dry-run']);
      expect(logSpy).toHaveBeenCalledWith('  Would keep: db/instance.ts (yours; never overwritten)');
      vi.restoreAllMocks();
    });

    it('should error without writing anything when --db has no kind', () => {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--db']);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error: --db needs a kind: --db sql (SQL tables) or --db kv (a key-value store)',
      );
      expect(process.exitCode).toBe(1);
      expect(existsSync(outputDir)).toBe(false);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should error without writing anything on an unknown --db kind', () => {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--db', 'redis', '--force']);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error: Unknown --db kind: "redis". Use --db sql (SQL tables) or --db kv (a key-value store)',
      );
      expect(process.exitCode).toBe(1);
      expect(existsSync(outputDir)).toBe(false);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should list both --db kinds in help output', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['--help']);
      const output = consoleSpy.mock.calls.map((c) => c[0]).join('\n');
      expect(output).toContain('--db <sql|kv>');
      consoleSpy.mockRestore();
    });
  });

  // `graph` draws the provider a run would generate; it writes no code.
  describe('graph', () => {
    function captureStdout(): { output: () => string; restore: () => void } {
      const chunks: string[] = [];
      const spy = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
        chunks.push(String(chunk));
        return true;
      }) as typeof process.stdout.write);
      return { output: () => chunks.join(''), restore: () => spy.mockRestore() };
    }

    it('should print a Mermaid flowchart of the default provider to stdout', () => {
      const stdout = captureStdout();
      run(['graph']);
      const lines = stdout.output().split('\n');
      stdout.restore();
      expect(process.exitCode).toBe(undefined);
      expect(lines[0]).toBe('flowchart LR');
      expect(lines.includes('    token["POST /token<br/>トークンエンドポイント"]')).toBe(true);
      expect(lines.includes('  consent -->|"code"| token')).toBe(true);
    });

    it('should print the JSON flow document with the module of each endpoint for a framework', () => {
      const stdout = captureStdout();
      run(['graph', 'hono', '--format', 'json']);
      const document = JSON.parse(stdout.output()) as {
        version: number;
        endpoints: { id: string; module?: string; steps: { module?: string }[] }[];
      };
      stdout.restore();
      expect(document.version).toBe(2);
      const token = document.endpoints.find((e) => e.id === 'token');
      expect(token?.module).toBe('endpoints/token/pipeline.ts');
      expect(token?.steps[0]?.module).toBe('endpoints/token/steps/parse-request.ts');
    });

    it('should name the pipeline of an endpoint and the file of a step under _oidc-provider/ for nextjs', () => {
      const stdout = captureStdout();
      run(['graph', 'nextjs', '--format', 'json']);
      const document = JSON.parse(stdout.output()) as {
        endpoints: { id: string; module?: string; steps: { module?: string; functionId?: string }[] }[];
      };
      stdout.restore();
      const discovery = document.endpoints.find((e) => e.id === 'discovery');
      expect(discovery?.module).toBe('_oidc-provider/endpoints/discovery/pipeline.ts');
      expect(discovery?.steps[0]?.module).toBe('_oidc-provider/endpoints/discovery/steps/collect-signing-algorithms.ts');
      expect(discovery?.steps[0]?.functionId).toBe(
        'nextjs:app/_oidc-provider/endpoints/discovery/steps/collect-signing-algorithms.ts#collectAdvertisedSigningKeys',
      );
      expect(document.endpoints.find((e) => e.id === 'login')?.module).toBe('_oidc-provider/endpoints/login/pipeline.ts');
    });

    it('should draw the steps of one endpoint with --detail steps --endpoint', () => {
      const stdout = captureStdout();
      run(['graph', '--detail', 'steps', '--endpoint', 'token', '--enable', 'token-exchange']);
      const output = stdout.output();
      stdout.restore();
      expect(output.startsWith('flowchart TD\n  subgraph token["POST /token<br/>トークンエンドポイント"]\n')).toBe(true);
      expect(output.includes('token__dispatch_token_exchange[')).toBe(true);
      expect(output.includes('subgraph authorize[')).toBe(false);
    });

    it('should write the diagram to the --output file', () => {
      const file = join(testDir, 'diagrams', 'op.mmd');
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['graph', '-o', file]);
      expect(logSpy).toHaveBeenCalledWith(`Wrote ${file}`);
      expect(readFileSync(file, 'utf-8').startsWith('flowchart LR\n')).toBe(true);
      vi.restoreAllMocks();
    });

    it('should error on an unknown format', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['graph', '--format', 'svg']);
      expect(errorSpy).toHaveBeenCalledWith('Error: --format needs one of mermaid, json, not "svg"');
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should error on an unknown detail level', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['graph', '--detail']);
      expect(errorSpy).toHaveBeenCalledWith('Error: --detail needs one of endpoints, steps');
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should error on an unknown endpoint', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['graph', '--endpoint', 'unknown-endpoint']);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error: Unknown endpoint: "unknown-endpoint". Endpoints of this configuration: discovery, authorization-server-metadata, jwks, authorize, login, consent, token, userinfo, introspection, revocation',
      );
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should error on an unknown framework', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['graph', 'koa']);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error: Unknown framework: "koa". Available frameworks: hono, express, fastify, nextjs',
      );
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should draw the rearranged provider of a flow document', () => {
      const stdout = captureStdout();
      run(['graph', '--format', 'json', '--disable', 'revocation']);
      const document = JSON.parse(stdout.output()) as {
        endpoints: { id: string; steps: { id: string }[] }[];
      };
      stdout.restore();
      const authorize = document.endpoints.find((e) => e.id === 'authorize');
      authorize!.steps = authorize!.steps.filter((s) => s.id !== 'verify-id-token-hint');
      document.endpoints.reverse();
      const file = join(testDir, 'op.flow.json');
      writeFileSync(file, JSON.stringify(document));

      const drawn = captureStdout();
      run(['graph', '--flow', file, '--format', 'json']);
      const redrawn = JSON.parse(drawn.output()) as { endpoints: { id: string; steps: { id: string }[] }[] };
      drawn.restore();
      expect(redrawn.endpoints.map((e) => e.id)).toEqual([
        'introspection',
        'userinfo',
        'token',
        'consent',
        'login',
        'authorize',
        'jwks',
        'authorization-server-metadata',
        'discovery',
      ]);
      expect(
        redrawn.endpoints.find((e) => e.id === 'authorize')?.steps.some((s) => s.id === 'verify-id-token-hint'),
      ).toBe(false);
    });

    // The flow document is checked when it is read, so graph refuses to draw an
    // order that generate refuses, whatever the framework (Next.js included).
    it('should refuse to draw a flow document that puts a step after the step that answers the request', () => {
      const stdout = captureStdout();
      run(['graph', '--format', 'json']);
      const document = JSON.parse(stdout.output()) as { endpoints: { id: string; steps: { id: string }[] }[] };
      stdout.restore();
      const revocation = document.endpoints.find((e) => e.id === 'revocation');
      const steps = revocation!.steps.filter((s) => s.id !== 'revoke-token');
      steps.splice(steps.findIndex((s) => s.id === 'respond') + 1, 0, { id: 'revoke-token' });
      revocation!.steps = steps;
      const file = join(testDir, 'op.flow.json');
      writeFileSync(file, JSON.stringify(document));

      const drawn = captureStdout();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['graph', 'nextjs', '--flow', file, '--format', 'json']);
      drawn.restore();
      expect(errorSpy).toHaveBeenCalledWith(
        `Error: ${file}: endpoint "revocation": step "revoke-token" must come before step "respond", which answers the request`,
      );
      expect(drawn.output()).toBe('');
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });
  });

  // --flow generates from a flow document instead of the feature flags.
  describe('--flow', () => {
    function writeFlowDocument(
      name: string,
      edit: (document: any) => void = () => {},
      graphArgs: string[] = ['hono'],
    ): string {
      const chunks: string[] = [];
      const spy = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
        chunks.push(String(chunk));
        return true;
      }) as typeof process.stdout.write);
      run(['graph', ...graphArgs, '--format', 'json']);
      spy.mockRestore();
      const document = JSON.parse(chunks.join(''));
      edit(document);
      const file = join(testDir, name);
      writeFileSync(file, JSON.stringify(document));
      return file;
    }

    it('should generate from the document graph wrote and record its inputs in the manifest', () => {
      const file = writeFlowDocument('op.flow.json');
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--flow', file]);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(undefined);
      const manifest = JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8'));
      expect(manifest.features.introspection).toBe(true);
      expect(manifest.steps).toBe(null);
      expect(manifest.endpointOrder).toBe(null);
      vi.restoreAllMocks();
    });

    it('should follow the feature flags of the document', () => {
      const file = writeFlowDocument('op.flow.json', (document) => {
        document.features.revocation = false;
        document.endpoints = document.endpoints.filter((e: { id: string }) => e.id !== 'revocation');
      });
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--flow', file]);
      expect(existsSync(join(outputDir, 'features', 'revocation'))).toBe(false);
      expect(existsSync(join(outputDir, 'features', 'introspection'))).toBe(true);
      vi.restoreAllMocks();
    });

    it('should record a rearranged endpoint order in the manifest', () => {
      const file = writeFlowDocument('op.flow.json', (document) => {
        document.endpoints.reverse();
      });
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--flow', file]);
      const manifest = JSON.parse(readFileSync(join(outputDir, '.maronn-openid-connect.json'), 'utf-8'));
      expect(manifest.endpointOrder).toEqual([
        'revocation',
        'introspection',
        'userinfo',
        'token',
        'consent',
        'login',
        'authorize',
        'jwks',
        'authorization-server-metadata',
        'discovery',
      ]);
      vi.restoreAllMocks();
    });

    it('should leave a step the document left out of the pipeline of the Next.js output', () => {
      const file = writeFlowDocument('op.flow.json', (document) => {
        const authorize = document.endpoints.find((e: { id: string }) => e.id === 'authorize');
        authorize.steps = authorize.steps.filter((s: { id: string }) => s.id !== 'verify-id-token-hint');
      });
      const outputDir = join(testDir, 'app');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['generate', 'nextjs', '-o', outputDir, '--flow', file]);
      const authorizeDir = join(outputDir, '_oidc-provider', 'endpoints', 'authorize');
      const pipeline = readFileSync(join(authorizeDir, 'pipeline.ts'), 'utf-8');
      expect(pipeline).toContain('parseAuthorizationRequest(');
      expect(pipeline).not.toContain('verifyIdTokenHint(');
      expect(readFileSync(join(authorizeDir, 'endpoint.ts'), 'utf-8')).not.toContain("'verify-id-token-hint'");
      expect(existsSync(join(authorizeDir, 'steps', 'verify-id-token-hint.ts'))).toBe(false);
      vi.restoreAllMocks();
    });

    it('should error without writing anything when the document is invalid', () => {
      const file = writeFlowDocument('op.flow.json', (document) => {
        const token = document.endpoints.find((e: { id: string }) => e.id === 'token');
        token.steps = token.steps.filter((s: { id: string }) => s.id !== 'authenticate-client');
      });
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--flow', file]);
      expect(errorSpy).toHaveBeenCalledWith(
        `Error: ${file}: endpoint "token" leaves out step "authenticate-client", which cannot be removed`,
      );
      expect(process.exitCode).toBe(1);
      expect(existsSync(outputDir)).toBe(false);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    // RFC 9449 §7.1 / §7.2: the generated pipeline would answer before the
    // check of the key the access token is bound to.
    it('should refuse a document that moves the DPoP binding check of UserInfo after the response', () => {
      const file = writeFlowDocument(
        'op.flow.json',
        (document) => {
          const userinfo = document.endpoints.find((e: { id: string }) => e.id === 'userinfo');
          const moved = userinfo.steps.find((s: { id: string }) => s.id === 'verify-dpop-access-token');
          const steps = userinfo.steps.filter((s: { id: string }) => s.id !== 'verify-dpop-access-token');
          steps.splice(steps.findIndex((s: { id: string }) => s.id === 'respond') + 1, 0, moved);
          userinfo.steps = steps;
        },
        ['hono', '--enable', 'dpop'],
      );
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--flow', file]);
      expect(errorSpy).toHaveBeenCalledWith(
        `Error: ${file}: endpoint "userinfo": step "verify-dpop-access-token" must come before step "respond", which answers the request`,
      );
      expect(process.exitCode).toBe(1);
      expect(existsSync(outputDir)).toBe(false);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    // RFC 9449 §5 / §5.2: the generated pipeline would answer an ID-JAG token
    // exchange before the DPoP proof is checked.
    it('should refuse a document that moves the ID-JAG issuance before the DPoP proof check', () => {
      const file = writeFlowDocument(
        'op.flow.json',
        (document) => {
          const token = document.endpoints.find((e: { id: string }) => e.id === 'token');
          const moved = token.steps.find((s: { id: string }) => s.id === 'dispatch-id-jag-issuance');
          const steps = token.steps.filter((s: { id: string }) => s.id !== 'dispatch-id-jag-issuance');
          steps.splice(steps.findIndex((s: { id: string }) => s.id === 'authenticate-client') + 1, 0, moved);
          token.steps = steps;
        },
        ['express', '--enable', 'dpop,id-jag'],
      );
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'express', '-o', outputDir, '--flow', file]);
      expect(errorSpy).toHaveBeenCalledWith(
        `Error: ${file}: endpoint "token": step "verify-dpop-proof" must come before step "dispatch-id-jag-issuance"`,
      );
      expect(process.exitCode).toBe(1);
      expect(existsSync(outputDir)).toBe(false);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should error when the flow file does not exist', () => {
      const outputDir = join(testDir, 'oidc-provider');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', outputDir, '--flow', join(testDir, 'missing.json')]);
      expect(errorSpy).toHaveBeenCalledWith(`Error: Flow file not found: ${join(testDir, 'missing.json')}`);
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should error when --flow has no file', () => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', join(testDir, 'oidc-provider'), '--flow']);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error: --flow needs a file: --flow <file> (the JSON that `maronn-oidc graph --format json` writes)',
      );
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should refuse --flow together with a feature flag', () => {
      const file = writeFlowDocument('op.flow.json');
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      run(['generate', 'hono', '-o', join(testDir, 'oidc-provider'), '--flow', file, '--enable', 'par']);
      expect(errorSpy).toHaveBeenCalledWith(
        'Error: --flow cannot be combined with --enable, --disable, --scope or --db: the flow document already carries the features, scopes and db it was drawn with',
      );
      expect(process.exitCode).toBe(1);
      vi.restoreAllMocks();
      process.exitCode = undefined;
    });

    it('should list --flow and the graph command in help output', () => {
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      run(['--help']);
      const output = consoleSpy.mock.calls.map((c) => c[0]).join('\n');
      expect(output).toContain('graph [framework]');
      expect(output).toContain('--flow <file>');
      expect(output).toContain('--format <mermaid|json>');
      expect(output).toContain('after the step that answers the request (the error step and a step another');
      consoleSpy.mockRestore();
    });
  });
});

describe('run explain', () => {
  function captureStdout(): { output: () => string; restore: () => void } {
    const chunks: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    return { output: () => chunks.join(''), restore: () => void (process.stdout.write = original) };
  }

  function explain(args: string[]): { stdout: string; errors: string[] } {
    const stdout = captureStdout();
    const errors: string[] = [];
    const errorSpy = vi.spyOn(console, 'error').mockImplementation((message?: unknown) => void errors.push(String(message)));
    try {
      run(['explain', ...args]);
    } finally {
      stdout.restore();
      errorSpy.mockRestore();
    }
    return { stdout: stdout.output(), errors };
  }

  it('should print the overview of the default provider without a target', () => {
    const { stdout } = explain([]);
    expect(stdout).toContain('Commands');
    expect(stdout).toContain('POST /token');
    expect(stdout).toContain('--enable par');
    expect(process.exitCode).toBeUndefined();
  });

  it('should list the steps of an endpoint', () => {
    const { stdout } = explain(['token']);
    expect(stdout).toContain('[authenticate-client] クライアントを認証する');
    expect(stdout).toContain('calls: extractClientCredentials, resolveAuthenticatedTokenClient');
  });

  it('should draw the functions of a step down to core, as deep as --depth says', () => {
    expect(explain(['token/authenticate-client', '--depth', '1']).stdout).not.toContain('validateSingleClientAuthMethod()');
    expect(explain(['token/authenticate-client']).stdout).toContain('validateSingleClientAuthMethod()');
  });

  it('should take the framework before or after the target and name the step function of the Next.js source', () => {
    const stepFunction = 'authenticateTokenClient()  nextjs app/_oidc-provider/endpoints/token/steps/authenticate-client.ts';

    expect(explain(['nextjs', 'token/authenticate-client']).stdout).toContain(stepFunction);
    expect(explain(['token/authenticate-client', 'nextjs']).stdout).toContain(stepFunction);
  });

  it('should show a function and, with --callers, the steps and flags it is reached from', () => {
    const { stdout } = explain(['fn', 'validateClientAuthMethodAllowed', '--callers']);
    expect(stdout).toContain('validateClientAuthMethodAllowed()  core client-auth.ts');
    expect(stdout).toContain('⇐ the function of step [authenticate-client] of POST /token  (every provider)');
    expect(stdout).toContain('(--enable ciba)');
  });

  it('should write the callers of a function as JSON, with those that reach it through an interface', () => {
    const document = JSON.parse(explain(['fn', 'hono:authenticateWithPassword', '--callers', '--format', 'json']).stdout) as {
      callers: Array<{ id: string; implementations?: string[] }>;
      functions: Record<string, unknown>;
      members: Record<string, unknown>;
    };
    const login = 'hono:oidc-provider/endpoints/login';
    expect(document.callers).toEqual([
      { id: `${login}/password-login.ts#createPasswordLogin` },
      { id: `${login}/login-method.ts#LoginMethod.authenticate`, implementations: [`${login}/password-login.ts#createPasswordLogin/LoginMethod.authenticate`] },
    ]);
    expect(document.functions).toHaveProperty([`${login}/password-login.ts#createPasswordLogin`]);
    expect(document.members).toHaveProperty([`${login}/login-method.ts#LoginMethod.authenticate`]);
  });

  it('should write the map as JSON with the flow and the functions it reaches', () => {
    const document = JSON.parse(explain(['hono', '--format', 'json']).stdout) as {
      version: number;
      framework: string;
      flow: { endpoints: { id: string; steps: { functionId?: string; calls: string[] }[] }[] };
      functions: Record<string, { name: string }>;
    };
    expect(document.version).toBe(2);
    expect(document.framework).toBe('hono');
    const step = document.flow.endpoints.find((e) => e.id === 'token')?.steps.find((s) => s.calls.length > 0);
    expect(step?.functionId).toMatch(/^hono:oidc-provider\/endpoints\/token\/steps\//);
    expect(document.functions[step?.calls[0] as string]?.name).toBeDefined();
  });

  it('should write the output to the --output file', () => {
    const file = join(tmpdir(), `maronn-explain-${Date.now()}.txt`);
    const { stdout } = explain(['token', '-o', file]);
    expect(stdout).toBe('');
    expect(readFileSync(file, 'utf-8')).toContain('POST /token');
    rmSync(file, { force: true });
  });

  it('should error on an unknown endpoint, step or function and on two targets', () => {
    expect(explain(['nope']).errors.join('\n')).toContain('Unknown endpoint "nope"');
    expect(explain(['token/nope']).errors.join('\n')).toContain('Unknown step "nope" of endpoint "token"');
    expect(explain(['fn', 'nope']).errors.join('\n')).toContain('Unknown function "nope"');
    expect(explain(['token', 'userinfo']).errors.join('\n')).toContain('explain takes one target');
    expect(explain(['fn']).errors.join('\n')).toContain('fn needs one function name');
    expect(process.exitCode).toBe(1);
    process.exitCode = undefined;
  });

  it('should error on a --depth that is not a whole number of 1 or more, and on an unknown --format', () => {
    expect(explain(['token/respond', '--depth', '0']).errors.join('\n')).toContain('--depth needs a whole number of 1 or more');
    expect(explain(['--format', 'mermaid']).errors.join('\n')).toContain('--format needs one of text, json');
    process.exitCode = undefined;
  });

  it('should list explain and its options in help output', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    run(['--help']);
    const output = logSpy.mock.calls.map((call) => call[0]).join('\n');
    logSpy.mockRestore();
    expect(output).toContain('explain [framework] [<endpoint>[/<step>] | fn <name>]');
    expect(output).toContain('--depth <n>');
    expect(output).toContain('--callers');
  });
});
