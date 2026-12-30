#!/usr/bin/env node

import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { configureFapi2, selectFapi2Features } from './presets.js';
import { generate, getAvailableFrameworks } from './generator.js';
import {
  AVAILABLE_FEATURES,
  EXPERIMENTAL_FEATURES,
  EXTENSION_FEATURES,
  resolveFeatures,
} from './registry.js';
import {
  enabledFeatureIds,
  findFeature,
  type ExtensionFeatureName,
  type OidcFeatureConfig,
} from './registry.js';
import type { GeneratedFile } from './generated-file.js';
import { fileHashesOf, fileHashOf, sortedByPath } from './file-hashes.js';
import { leftoversOf, planUpdate, readRecordedHashes, type PlannedUpdate } from './update.js';
import { resolveCustomScopes } from './scopes.js';
import { STEPS_CONFIG_FILENAME, type StepChanges } from './steps/config.js';
import { answersMissingFrom, callsMissingFrom } from './steps/steps.js';
import { resolveDbKind, type DbKind } from './db.js';
import { buildOpFlow } from './flow/build.js';
import { renderMermaid, type MermaidDetail } from './flow/mermaid.js';
import { annotateFlowModules } from './flow/modules.js';
import { applyFlowSelection, parseFlowFile, type FlowSelection } from './flow/flow-file.js';
import type { OpFlow } from './flow/types.js';
import { readCodeGraph } from './extract/templates.js';
import { buildOpMap, callersOf, endpointOf, everyFeature, functionOf, graphOfFunction, reachedFrom, stepOf, stepRoots, stepUses } from './explain/map.js';
import { renderEndpoint, renderFunction, renderOverview, renderStep } from './explain/text.js';

// The packages the generated code of a framework imports. The screens of
// every output but Next.js are hono/jsx, so Express and Fastify need hono too
// (as the JSX runtime). core is not among them: it is generated into the
// output (core/; _oidc-provider/core/ for Next.js).
const INSTALL_PACKAGES: Record<string, { packages: readonly string[]; devPackages: readonly string[] }> = {
  hono: { packages: ['hono'], devPackages: [] },
  express: { packages: ['express', 'hono'], devPackages: ['@types/express'] },
  fastify: { packages: ['fastify', 'hono'], devPackages: [] },
  nextjs: { packages: [], devPackages: ['next', 'react', 'react-dom'] },
};

const EXPERIMENTAL_PACKAGE = '@maronn-openid-connect/experimental';
const GOOGLE_LOGIN_PACKAGE = '@maronn-openid-connect/google-login';

/** What generate and setup say is left to do, or to know, for each extension feature they generated. */
const EXTENSION_NOTES: Record<ExtensionFeatureName, string> = {
  'par': 'par: Configure the request_uri lifetime and request policy in features/par/config.ts.\n',
  'jarm': 'jarm: Configure query.jwt signing in features/jarm/config.ts.\n',
  'ciba': 'ciba: Configure the polling flow and login_hint resolution in features/ciba/config.ts.\n',
  'jwt-introspection-response': 'jwt-introspection-response: Requires introspection. Configure introspectionSigningAlg and a matching signing key.\n',
  'dynamic-client-registration': 'dynamic-client-registration: Set a registration policy and restrict access to POST /register before deployment.\n',
  'rp-initiated-logout': 'rp-initiated-logout: Register postLogoutRedirectUris on each client (features/rp-initiated-logout/config.ts); a logout is redirected only to one of them, on an exact match.\n',
  'backchannel-logout': 'backchannel-logout: Requires rp-initiated-logout. Register backchannelLogoutUri on each client (features/backchannel-logout/config.ts); Logout Tokens are sent only to https URLs of public hosts.\n',
  'frontchannel-logout': 'frontchannel-logout: Requires rp-initiated-logout. Register frontchannelLogoutUri on each client (features/frontchannel-logout/config.ts), on the origin of one of its redirectUris.\n',
  'session-management': 'session-management: Requires rp-initiated-logout. RPs embed the check_session_iframe (GET /session/check); its browser state cookie is Secure and SameSite=None, so serve the OP over https.\n',
  'google-login':
    'google-login: the button renders once config.googleLogin.clientId is set (the generated\n' +
    'Next.js output and the samples read GOOGLE_CLIENT_ID). Register <issuer>/login/google as an\n' +
    'authorized redirect URI of that Google OAuth client. Node.js 22+ only.\n',
  dpop:
    'dpop: the DPoP proof checks are generated into features/dpop/ (_oidc-provider/features/dpop/\n' +
    'for Next.js), with no package to install, so change the policy there. A client opts in by\n' +
    'sending a DPoP proof in the DPoP header of its token requests: the access token is then bound\n' +
    'to its key (token_type DPoP), and so is the refresh token of a public client, which then needs\n' +
    'a proof of the same key each time it is used; without one the tokens stay Bearer. A client\n' +
    'registered with dpopBoundAccessTokens: true (dpop_bound_access_tokens, which POST /register of\n' +
    'dynamic-client-registration also registers, false when omitted) must send one with every token\n' +
    'request. An authorization request with dpop_jkt (the JWK Thumbprint of a key) binds its code to\n' +
    'that key, so the code is exchanged only with a proof of that key; with par, a pushed\n' +
    'authorization request with a DPoP proof in its DPoP header binds its code to the key of that\n' +
    'proof too. The UserInfo endpoint takes a bound access token only with the DPoP scheme\n' +
    '(Authorization: DPoP) and a proof of the same key, and rejects it as a Bearer token. With\n' +
    'dpopNonceRequiredAtAuthorizationServer: true (OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1\n' +
    'for Next.js), the token and PAR endpoints put a nonce in DPoP-Nonce on their responses, after\n' +
    'parsing, to a request whose DPoP header is one non-empty value without whitespace, and reject\n' +
    'a proof without a nonce they recently gave (use_dpop_nonce). With\n' +
    'dpopNonceRequiredAtResourceServer: true (OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1 for\n' +
    'Next.js), the UserInfo endpoint gives requests with the DPoP scheme a nonce of its own in\n' +
    'DPoP-Nonce and rejects a proof without a nonce it recently gave (401 use_dpop_nonce). Give\n' +
    'every instance the same secret of at least 32 bytes (the dpopNonceSecret option of applyOidc();\n' +
    'OIDC_DPOP_NONCE_SECRET for Next.js): without one, an instance accepts only its own\n' +
    'nonces, and a shorter one turns every response that would carry a nonce into a 500 without one.\n',
  mtls:
    'mtls: the reading of the client certificate and the binding of tokens to it are generated into\n' +
    'features/mtls/ (_oidc-provider/features/mtls/ for Next.js), with no package to install, so change\n' +
    'the policy there. The OP does not terminate TLS and does not verify certificates: run it behind\n' +
    'a TLS terminating reverse proxy that puts the client certificate of the handshake in the\n' +
    'Client-Cert header (RFC 9440) and removes or overwrites that header when a client sent it. Where\n' +
    'the certificate arrives another way, change mtlsRequestOf() (request.ts) and\n' +
    'readClientCertificate() (certificate.ts). For tls_client_auth, register one certificate SAN.\n' +
    'Set certificatePolicy.trustVerifiedClientCert only behind a trusted proxy which strips caller\n' +
    'headers and forwards verified leaves only. A client opts in to token binding by registering\n' +
    'tlsClientCertificateBoundAccessTokens: true (tls_client_certificate_bound_access_tokens, which\n' +
    'POST /register of dynamic-client-registration also registers, false when omitted): its access\n' +
    'tokens are then bound to the certificate of the token request (cnf x5t#S256, token_type Bearer),\n' +
    'a token request without a certificate or with a DPoP proof is rejected (invalid_request), and the\n' +
    'UserInfo endpoint takes the token only with that certificate. The refresh token of such a client\n' +
    'is bound to the certificate too when the client is a public client (none): a refresh is then\n' +
    'accepted only with that certificate (invalid_grant otherwise). The tokens of any other client are\n' +
    'not bound to a certificate. Set mtlsEndpointAliases of the config to publish\n' +
    'mtls_endpoint_aliases.\n',
};

/** The step that registers the clients and users the generated OP starts without. */
const REGISTER_STEP =
  'Register your clients and users with registerClient() and registerUser() of db/ (registerDevelopmentUsers() of development.ts adds testuser and otheruser)';

/** What the generated code of an output without --db keeps its data in, and how to change that. */
const MEMORY_STORES_STEP =
  'The data is kept in memory (db/): generate with --db sql or --db kv, or pass your own ProviderStores as storage';

/** The packages the code of the enabled features imports (packages of registry.ts), each once. */
function featurePackagesOf(features: OidcFeatureConfig): string[] {
  return [...new Set(enabledFeatureIds(features).flatMap((id) => findFeature(id)?.packages ?? []))];
}

/**
 * The command that installs what the generated code imports: the packages of
 * the framework, then the packages of the enabled features, and the
 * development packages of the framework.
 */
function installCommandOf(framework: string, features: OidcFeatureConfig): string {
  const install = INSTALL_PACKAGES[framework] ?? { packages: [], devPackages: [] };
  const packages = [...install.packages, ...featurePackagesOf(features)];
  return [
    ...(packages.length > 0 ? [`pnpm add ${packages.join(' ')}`] : []),
    ...(install.devPackages.length > 0 ? [`pnpm add -D ${install.devPackages.join(' ')}`] : []),
  ].join(' && ');
}

const SETUP_UNSUPPORTED_FRAMEWORKS = new Set(['nextjs']);

/**
 * Manifest recording which CLI version and which inputs produced the output,
 * so a user can later diff their code against the release that generated it,
 * and the SHA-256 of every file the CLI wrote (files), so a later generation
 * can tell the files the user changed from the ones they did not.
 * It is machine-written, never user-edited, so it is exempt from the overwrite
 * guard and refreshed on every (non-dry-run) generation.
 */
const MANIFEST_FILENAME = '.maronn-openid-connect.json';

// src/ and dist/ both sit one level below the package root, so ../package.json
// resolves to this package's own manifest from either build state.
const CLI_VERSION: string = (
  createRequire(import.meta.url)('../package.json') as { version: string }
).version;

const IMPORT_PLACEHOLDER = '// <!-- OIDC_IMPORT_PLACEHOLDER -->';
const SETUP_PLACEHOLDER = '// <!-- OIDC_SETUP_PLACEHOLDER -->';
const APPLY_OIDC_CALL = 'applyOidc(app);';

/**
 * Framework-specific app construction line shown between the two placeholders in
 * the missing-placeholder error, so the example the user copies matches the
 * framework they ran `setup` for.
 */
const ENTRY_APP_EXAMPLES: Record<string, string> = {
  hono: 'const app = new Hono();',
  express: 'const app = express();',
  fastify: 'const app = Fastify();',
};
const DEFAULT_ENTRY_APP_EXAMPLE = 'const app = /* your framework app instance */;';

function printUsage(): void {
  const frameworks = getAvailableFrameworks().join(', ');
  const features = AVAILABLE_FEATURES.join(', ');
  const experimentalFeatures = EXPERIMENTAL_FEATURES.join(', ');
  const extensionFeatures = EXTENSION_FEATURES.join(', ');
  console.log(`
Usage: maronn-oidc <command> [framework] [options]

Commands:
  generate <framework>  Generate OIDC provider code for the specified framework
  setup <framework>     Generate OIDC provider code and apply it to an existing entry file
  graph [framework]     Draw the provider a generate run produces: its endpoints
                        (boxes), the steps inside each endpoint (one box per
                        generated function) and the arrows between them
  explain [framework] [<endpoint>[/<step>] | fn <name>]
                        Walk the map of the provider: without a target, the
                        commands, frameworks, endpoints and features; an
                        endpoint lists its steps; a step shows the functions it
                        calls down to core, each with its role; fn <name> shows
                        a function, what it calls and (--callers) where it is used

Frameworks: ${frameworks}

Options:
  --output, -o <dir>    Output directory (default: ./oidc-provider); for graph, the
                        file to write instead of printing to stdout
  --entry, -e <file>    Entry file to patch with OIDC setup (setup command only, default: ./src/index.ts)
  --fapi2               Generate with authenticated PAR, S256, mTLS, DPoP and ES256.
                        Add --enable request-object,jarm to require JAR and JARM.
                        Configure HTTPS, trusted certificate input and signing keys.
  --enable <features>   Comma-separated features to enable (repeatable)
  --disable <features>  Comma-separated features to remove from the default set (repeatable)
  --scope <scopes>      Comma-separated custom scopes the provider accepts (repeatable)
  --db <sql|kv>         Keep the provider's data in SQL tables (sql) or a key-value store (kv); you write db/instance.ts
  --flow <file>         Generate (or draw) from a flow document: the JSON that
                        \`graph --format json\` writes, possibly rearranged. Replaces
                        --enable / --disable / --scope / --db
  --format <mermaid|json>
                        graph only: Mermaid flowchart (default) or the JSON flow document
  --detail <endpoints|steps>
                        graph only: one box per endpoint (default), or the steps inside each
  --endpoint <ids>      graph only: comma-separated endpoint ids to draw (repeatable; default: all)
  --no-error-edges      graph only: leave out the dashed arrows into the error steps
  --depth <n>           explain only: how many levels of calls to show under a step or
                        a function (default: 2)
  --callers             explain fn only: also show the functions, steps and endpoints
                        that call the function
  --force               Overwrite files that already exist in the output directory
  --update              Overwrite only the files you have not changed since they were
                        generated (by the hashes in .maronn-openid-connect.json); the
                        files you changed are kept and listed
  --dry-run             Show what would be written without writing anything
  --help, -h            Show this help message

Features (all enabled by default): ${features}

Experimental features (disabled by default): ${experimentalFeatures}
  Provided by the separate ${EXPERIMENTAL_PACKAGE} package. APIs are unstable
  and may change in a breaking way. Enable one with, e.g.: --enable token-exchange

Extension features (disabled by default): ${extensionFeatures}
  par, jarm, ciba, jwt-introspection-response, dynamic-client-registration,
  rp-initiated-logout, backchannel-logout, frontchannel-logout and
  session-management are generated under features/ with no extra package.
  Enable individually with --enable, e.g. --enable par,jarm. JWT introspection
  requires introspection; backchannel-logout, frontchannel-logout and
  session-management require rp-initiated-logout.
  google-login (${GOOGLE_LOGIN_PACKAGE}): adds a "Sign in with Google" button to
  the login page and a POST /login/google callback that verifies the ID token
  Google posts there with Google's official google-auth-library. Node.js 22+
  only. Set config.googleLogin.clientId (the generated Next.js output and the
  samples read GOOGLE_CLIENT_ID) and register <issuer>/login/google as an
  authorized redirect URI of that Google OAuth client. Enable with:
  --enable google-login
  dpop: OAuth 2.0 DPoP (RFC 9449). Generates the checks of a DPoP proof into
  features/dpop/ (_oidc-provider/features/dpop/ for Next.js) with no package
  to install, so change the policy there; the CORS of the endpoints clients
  call allows the DPoP header. The token endpoint checks the DPoP proof of a
  request and binds the access token to its key (token_type DPoP), and the
  refresh token of a public client too, which then needs a proof of the same
  key each time it is used; without a proof the tokens stay Bearer. A client
  registered with dpopBoundAccessTokens: true (dpop_bound_access_tokens, which
  POST /register of dynamic-client-registration also registers, false when
  omitted) must send a proof with every token request. An authorization
  request with dpop_jkt (the JWK Thumbprint of a key) binds its code to that
  key, so the code is exchanged only with a proof of that key; with par, a
  pushed authorization request with a DPoP proof in its DPoP header binds its
  code to the key of that proof too. The UserInfo endpoint takes a bound
  access token only with the DPoP scheme (Authorization: DPoP) and a proof of
  the same key, and rejects it as a Bearer token. With
  dpopNonceRequiredAtAuthorizationServer: true
  (OIDC_DPOP_NONCE_REQUIRED_AT_AUTHORIZATION_SERVER=1 for Next.js), the token
  and PAR endpoints put a nonce in DPoP-Nonce on their responses, after
  parsing, to a request whose DPoP header is one non-empty value without
  whitespace, and reject a proof without a nonce they recently gave
  (use_dpop_nonce). With dpopNonceRequiredAtResourceServer: true
  (OIDC_DPOP_NONCE_REQUIRED_AT_RESOURCE_SERVER=1 for Next.js), the UserInfo
  endpoint gives requests with the DPoP scheme a nonce of its own in
  DPoP-Nonce and rejects a proof without a nonce it recently gave (401
  use_dpop_nonce). Give every instance the same secret of at least 32 bytes
  (the dpopNonceSecret option of applyOidc();
  OIDC_DPOP_NONCE_SECRET for Next.js): without one, an instance accepts only
  its own nonces, and a shorter one turns every response that would carry a
  nonce into a 500 without one. Web Crypto only, so it runs on edge runtimes
  too.
  Enable with:
  --enable dpop
  mtls: OAuth 2.0 Mutual-TLS certificate-bound access tokens (RFC 8705).
  Generates the reading of the client certificate and the binding of tokens to
  it into features/mtls/ (_oidc-provider/features/mtls/ for Next.js) with no
  package to install, so change the policy there. The OP does not terminate
  TLS and does not verify certificates: run it behind a TLS terminating
  reverse proxy that puts the client certificate in the Client-Cert header
  (RFC 9440) and removes or overwrites that header when a client sent it. The
  token endpoint binds the access tokens of a client registered with
  tlsClientCertificateBoundAccessTokens: true
  (tls_client_certificate_bound_access_tokens, which POST /register of
  dynamic-client-registration also registers, false when omitted) to the
  certificate of the token request (cnf x5t#S256, token_type Bearer), and
  rejects a token request of such a client without a certificate or with a
  DPoP proof (invalid_request). The UserInfo endpoint takes a
  certificate-bound token only with that certificate. Set mtlsEndpointAliases
  of the config to publish mtls_endpoint_aliases. Web Crypto only, so it runs
  on edge runtimes too.
  Enable with:
  --enable mtls

Custom scopes (none declared by default): the standard scopes (openid, profile,
  email, address, phone, offline_access) are always handled by the generated
  provider. Declare anything else with --scope, e.g.:
    --scope reports.read,reports.write
  The declared scopes are advertised in scopes_supported, and a request for a
  value that was never declared is rejected with invalid_scope. Which End-User
  may be granted which scope is left to the generated code: scopes.ts holds
  resolveGrantableScopes(), already wired into consent, SSO, prompt=none and the
  device / CIBA approvals, as the one place to write that filtering.

Flow documents (graph / --flow): \`maronn-oidc graph --format json\` describes the
  provider as endpoints, steps and arrows, with the features, scopes and db of
  the run. Edit it (drop a removable step, reorder independent steps, reorder
  the endpoints, switch a feature) and generate from it with --flow <file>;
  what the document says is checked against the catalog, so a step another
  step depends on can never be dropped by accident, and no step can be put
  after the step that answers the request (the error step and a step another
  step calls aside). To switch a feature, change its flag in features
  together with its endpoints and steps, or redraw the document with
  graph --enable <id> (or --disable <id>) --format json, which gets all of
  them right. Screen endpoints (login, login-google, consent, device, ciba,
  logout, check-session) have a fixed sequence of steps. The generated code
  follows a rearranged step order for every framework: the blocks of a
  pipeline.ts are left out and put in the order of the document.

Database (--db sql | --db kv): the provider keeps its clients, users,
  authorization transactions, codes, tokens, sessions and consent in your
  database instead of memory. Either kind generates db/ (_oidc-provider/db/
  for Next.js, whose --db kv instance.ts runs on Upstash Redis or node:sqlite
  as generated), where db/stores.ts,
  db/clients.ts and db/users.ts read and write the data; the tables and keys
  of Sign in with Google are generated either way, and the OP writes them
  only with --enable google-login. Register clients with
  registerClient() in db/clients.ts and users with registerUser() in
  db/users.ts. The one file you write is db/instance.ts: createDatabase()
  returns your database. The CLI creates it only when it is missing and never
  overwrites it, even with --force.

  --db sql: SQL tables. db/schema.sql defines them (the same SQL runs on
  SQLite, Cloudflare D1 and PostgreSQL), and createDatabase() wraps whichever
  driver or ORM you use in two methods that each run one statement.

  --db kv: a key-value store. db/keys.ts lays out the keys, and
  createDatabase() wraps your store in get, set, setIfAbsent and delete.
  setIfAbsent must be atomic (Redis SET NX, for one) and a read must see the
  writes before it, which Cloudflare Workers KV does not guarantee: use D1
  (--db sql) on Cloudflare.
`);
}

/** What --db generated, printed after generation, and the next step it leaves to the user. */
function dbGuidance(db: DbKind, dbDir: string, framework?: string): { summary: string; step: string } {
  const registerFunctions = `registerClient() (${dbDir}/clients.ts) and registerUser() (${dbDir}/users.ts)`;
  const registration = `register clients and users with ${registerFunctions}`;
  if (db === 'kv' && framework === 'nextjs') {
    return {
      summary:
        `Key-value store (--db kv): the provider keeps its data under the keys of ${dbDir}/keys.ts.\n` +
        `${dbDir}/instance.ts runs on Upstash Redis (UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN)\n` +
        'or on node:sqlite; that file is yours and is never overwritten. The provider reads its clients\n' +
        `and users from the store: register them with ${registerFunctions}.\n`,
      step: `Register clients and users with ${registerFunctions}`,
    };
  }
  if (db === 'kv') {
    return {
      summary:
        `Key-value store (--db kv): the provider keeps its data under the keys of ${dbDir}/keys.ts.\n` +
        `Write createDatabase() in ${dbDir}/instance.ts (examples inside); that file is yours and is\n` +
        'never overwritten. Its setIfAbsent() must be atomic. The provider reads its clients and users\n' +
        `from the store: register them with ${registerFunctions}.\n`,
      step: `Write createDatabase() in ${dbDir}/instance.ts for your key-value store and ${registration}`,
    };
  }
  return {
    summary:
      `Database (--db sql): the provider keeps its data in the SQL tables of ${dbDir}/schema.sql.\n` +
      `Write createDatabase() in ${dbDir}/instance.ts (examples inside); that file is yours and is\n` +
      'never overwritten. The provider reads its clients and users from the tables: register them\n' +
      `with ${registerFunctions}.\n`,
    step: `Write createDatabase() in ${dbDir}/instance.ts, apply ${dbDir}/schema.sql to your database and ${registration}`,
  };
}

interface ParsedArgs {
  command?: string;
  framework?: string;
  /** --output; undefined when not given (generate defaults to ./oidc-provider, graph to stdout). */
  outputDir: string | undefined;
  entryFile: string;
  fapi2: boolean;
  enable: string[];
  disable: string[];
  scope: string[];
  /** undefined without --db, null for --db without a kind. */
  db: string | null | undefined;
  /** --flow <file>; null for --flow without a file. */
  flow: string | null | undefined;
  /** graph: --format; null for --format without a value. */
  format: string | null | undefined;
  /** graph: --detail; null for --detail without a value. */
  detail: string | null | undefined;
  /** graph: --endpoint ids (raw, comma-separated). */
  endpoint: string[];
  /** graph: --no-error-edges. */
  errorEdges: boolean;
  /** The words after the command (the framework, and the target of explain). */
  positionals: string[];
  /** explain: --depth; null for --depth without a value. */
  depth: string | null | undefined;
  /** explain: --callers. */
  callers: boolean;
  force: boolean;
  /** --update: overwrite only the files the user has not changed (by the hashes the manifest recorded). */
  update: boolean;
  dryRun: boolean;
  help: boolean;
}

/** The value after a flag, or null when the next word is another flag (or nothing). */
function flagValue(args: string[], index: number): string | null {
  const value = args[index + 1];
  return value === undefined || value.startsWith('-') ? null : value;
}

function parseArgs(args: string[]): ParsedArgs {
  let command: string | undefined;
  let framework: string | undefined;
  let outputDir: string | undefined;
  let entryFile = './src/index.ts';
  const enable: string[] = [];
  const disable: string[] = [];
  // Kept raw here; splitting and validation are resolveCustomScopes()'s job.
  const scope: string[] = [];
  let db: string | null | undefined;
  let flow: string | null | undefined;
  let format: string | null | undefined;
  let detail: string | null | undefined;
  const endpoint: string[] = [];
  let errorEdges = true;
  const positionals: string[] = [];
  let depth: string | null | undefined;
  let callers = false;
  let fapi2 = false;
  let force = false;
  let update = false;
  let dryRun = false;
  let help = false;

  const splitFeatureList = (value: string | undefined): string[] =>
    (value ?? '').split(',').map((f) => f.trim()).filter((f) => f.length > 0);

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--output' || arg === '-o') {
      i++;
      outputDir = args[i] ?? outputDir;
    } else if (arg === '--entry' || arg === '-e') {
      i++;
      entryFile = args[i] ?? entryFile;
    } else if (arg === '--fapi2') {
      fapi2 = true;
    } else if (arg === '--enable') {
      i++;
      enable.push(...splitFeatureList(args[i]));
    } else if (arg === '--disable') {
      i++;
      disable.push(...splitFeatureList(args[i]));
    } else if (arg === '--scope') {
      i++;
      const value = args[i];
      if (value !== undefined) scope.push(value);
    } else if (arg === '--db') {
      // The kind is the next word; another flag (or nothing) after --db means
      // the kind was left out, which resolveDbKind() reports.
      db = flagValue(args, i);
      if (db !== null) i++;
    } else if (arg === '--flow') {
      flow = flagValue(args, i);
      if (flow !== null) i++;
    } else if (arg === '--format') {
      format = flagValue(args, i);
      if (format !== null) i++;
    } else if (arg === '--detail') {
      detail = flagValue(args, i);
      if (detail !== null) i++;
    } else if (arg === '--endpoint') {
      i++;
      endpoint.push(...splitFeatureList(args[i]));
    } else if (arg === '--no-error-edges') {
      errorEdges = false;
    } else if (arg === '--depth') {
      depth = flagValue(args, i);
      if (depth !== null) i++;
    } else if (arg === '--callers') {
      callers = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--update') {
      update = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === undefined) {
      continue;
    } else if (!command) {
      command = arg;
    } else {
      positionals.push(arg);
    }
  }
  // explain names its target before or after the framework; every other command takes the framework first.
  if (command !== 'explain') framework = positionals[0];

  return {
    command,
    framework,
    outputDir,
    entryFile,
    fapi2,
    enable,
    disable,
    scope,
    db,
    flow,
    format,
    detail,
    endpoint,
    errorEdges,
    positionals,
    depth,
    callers,
    force,
    update,
    dryRun,
    help,
  };
}

/**
 * What a run generates: the features, scopes and db, plus (with --flow) the
 * rearranged steps and the endpoint order the flow document asks for.
 */
interface GenerationInputs {
  features: OidcFeatureConfig;
  scopes: string[];
  db: DbKind | undefined;
  flow: FlowSelection | undefined;
}

/**
 * Resolve the generation inputs from the flags, or from the flow document when
 * --flow is given. The two are exclusive: a document already carries the
 * features, scopes and db it was drawn with, so a flag beside it would either
 * be ignored or contradict it.
 *
 * @throws {Error} on an invalid combination, a missing or invalid flow file,
 *   or an invalid flag value.
 */
function resolveGenerationInputs(parsed: ParsedArgs): GenerationInputs {
  if (parsed.flow === undefined) {
    return {
      features: resolveFeatures({ enable: parsed.enable, disable: parsed.disable }),
      scopes: resolveCustomScopes({ scope: parsed.scope }),
      db: resolveDbKind(parsed.db),
      flow: undefined,
    };
  }
  if (parsed.flow === null) {
    throw new Error('--flow needs a file: --flow <file> (the JSON that `maronn-oidc graph --format json` writes)');
  }
  if (parsed.enable.length > 0 || parsed.disable.length > 0 || parsed.scope.length > 0 || parsed.db !== undefined) {
    throw new Error(
      '--flow cannot be combined with --enable, --disable, --scope or --db: ' +
        'the flow document already carries the features, scopes and db it was drawn with',
    );
  }
  if (!existsSync(parsed.flow)) {
    throw new Error(`Flow file not found: ${parsed.flow}`);
  }
  const selection = parseFlowFile(readFileSync(parsed.flow, 'utf-8'), parsed.flow);
  return { features: selection.features, scopes: selection.scopes, db: selection.db, flow: selection };
}

const GRAPH_FORMATS = ['mermaid', 'json'] as const;
type GraphFormat = (typeof GRAPH_FORMATS)[number];
const GRAPH_DETAILS: readonly MermaidDetail[] = ['endpoints', 'steps'];

function resolveGraphFormat(value: string | null | undefined): GraphFormat {
  if (value === undefined) return 'mermaid';
  if (value !== null && (GRAPH_FORMATS as readonly string[]).includes(value)) return value as GraphFormat;
  throw new Error(`--format needs one of ${GRAPH_FORMATS.join(', ')}${value === null ? '' : `, not "${value}"`}`);
}

function resolveGraphDetail(value: string | null | undefined): MermaidDetail {
  if (value === undefined) return 'endpoints';
  if (value !== null && (GRAPH_DETAILS as readonly string[]).includes(value)) return value as MermaidDetail;
  throw new Error(`--detail needs one of ${GRAPH_DETAILS.join(', ')}${value === null ? '' : `, not "${value}"`}`);
}

/** The flow of a run: the catalog for its inputs, rearranged as its flow document asks. */
function resolveOpFlow(inputs: GenerationInputs, framework: string | undefined): OpFlow {
  const catalog = buildOpFlow({
    features: inputs.features,
    scopes: inputs.scopes,
    ...(inputs.db === undefined ? {} : { db: inputs.db }),
    ...(framework === undefined ? {} : { framework }),
  });
  const flow = inputs.flow === undefined ? catalog : applyFlowSelection(catalog, inputs.flow);
  return framework === undefined ? flow : annotateFlowModules(flow, framework);
}

/**
 * `graph [framework]`: print (or write) the provider as boxes and arrows.
 * Nothing is generated.
 */
function runGraph(parsed: ParsedArgs): void {
  if (parsed.framework !== undefined && !getAvailableFrameworks().includes(parsed.framework)) {
    throw new Error(
      `Unknown framework: "${parsed.framework}". Available frameworks: ${getAvailableFrameworks().join(', ')}`,
    );
  }
  const format = resolveGraphFormat(parsed.format);
  const detail = resolveGraphDetail(parsed.detail);
  const flow = resolveOpFlow(resolveGenerationInputs(parsed), parsed.framework);
  const endpoints = parsed.endpoint.length > 0 ? parsed.endpoint : undefined;
  const output =
    format === 'json'
      ? `${JSON.stringify(endpoints === undefined ? flow : pickEndpoints(flow, endpoints), null, 2)}\n`
      : renderMermaid(flow, {
          detail,
          errorEdges: parsed.errorEdges,
          ...(endpoints === undefined ? {} : { endpoints }),
        });
  if (parsed.outputDir === undefined) {
    process.stdout.write(output);
    return;
  }
  const dir = dirname(parsed.outputDir);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(parsed.outputDir, output, 'utf-8');
  console.log(`Wrote ${parsed.outputDir}`);
}

/** The flow restricted to some endpoints (and the arrows among them), for --endpoint with --format json. */
function pickEndpoints(flow: OpFlow, ids: string[]): OpFlow {
  const known = new Set(flow.endpoints.map((e) => e.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown endpoint: ${unknown.map((id) => `"${id}"`).join(', ')}. ` +
        `Endpoints of this configuration: ${flow.endpoints.map((e) => e.id).join(', ')}`,
    );
  }
  const wanted = new Set(ids);
  return {
    ...flow,
    endpoints: flow.endpoints.filter((e) => wanted.has(e.id)),
    edges: flow.edges.filter((e) => wanted.has(e.from) && wanted.has(e.to)),
  };
}

const EXPLAIN_FORMATS = ['text', 'json'] as const;
type ExplainFormat = (typeof EXPLAIN_FORMATS)[number];

function resolveExplainFormat(value: string | null | undefined): ExplainFormat {
  if (value === undefined) return 'text';
  if (value !== null && (EXPLAIN_FORMATS as readonly string[]).includes(value)) return value as ExplainFormat;
  throw new Error(`--format needs one of ${EXPLAIN_FORMATS.join(', ')}${value === null ? '' : `, not "${value}"`}`);
}

function resolveDepth(value: string | null | undefined): number {
  if (value === undefined) return 2;
  const depth = value === null ? Number.NaN : Number(value);
  if (!Number.isInteger(depth) || depth < 1) {
    throw new Error(`--depth needs a whole number of 1 or more${value === null ? '' : `, not "${value}"`}`);
  }
  return depth;
}

/** The target of explain: nothing, an endpoint, a step of an endpoint, or a function. */
type ExplainTarget =
  | { kind: 'overview' }
  | { kind: 'endpoint'; endpoint: string }
  | { kind: 'step'; endpoint: string; step: string }
  | { kind: 'function'; name: string };

/** The framework and the target among the words after `explain`. */
function resolveExplainWords(words: string[]): { framework: string | undefined; target: ExplainTarget } {
  const frameworks = getAvailableFrameworks();
  const framework = words.find((word) => frameworks.includes(word));
  const rest = words.filter((word) => word !== framework);
  if (rest.length === 0) return { framework, target: { kind: 'overview' } };
  if (rest[0] === 'fn') {
    const name = rest[1];
    if (name === undefined || rest.length > 2) throw new Error('fn needs one function name: explain fn <name>');
    return { framework, target: { kind: 'function', name } };
  }
  if (rest.length > 1) {
    throw new Error(
      `explain takes one target, not "${rest.join('" and "')}": an endpoint, <endpoint>/<step>, or fn <name>` +
        (framework === undefined ? ` (frameworks: ${frameworks.join(', ')})` : ''),
    );
  }
  const [endpoint, step, ...more] = (rest[0] as string).split('/');
  if (endpoint === undefined || endpoint === '' || more.length > 0 || step === '') {
    throw new Error(`Name a target as <endpoint> or <endpoint>/<step>, not "${rest[0]}"`);
  }
  return { framework, target: step === undefined ? { kind: 'endpoint', endpoint } : { kind: 'step', endpoint, step } };
}

/**
 * `explain [framework] [target]`: print (or write) the map of the provider,
 * or one endpoint, step or function of it.
 */
function runExplain(parsed: ParsedArgs): void {
  const { framework, target } = resolveExplainWords(parsed.positionals);
  const format = resolveExplainFormat(parsed.format);
  const depth = resolveDepth(parsed.depth);
  const graph = readCodeGraph();
  const flow = resolveOpFlow(resolveGenerationInputs(parsed), framework);
  const map = buildOpMap({ flow, graph, frameworks: getAvailableFrameworks(), ...(framework === undefined ? {} : { framework }) });
  let text: string;
  let json: unknown;
  switch (target.kind) {
    case 'overview':
      text = renderOverview(map);
      json = map;
      break;
    case 'endpoint': {
      const endpoint = endpointOf(flow, target.endpoint);
      text = renderEndpoint(map, endpoint);
      json = {
        version: 2,
        ...(framework === undefined ? {} : { framework }),
        endpoint,
        ...reachedFrom(map, endpoint.steps.flatMap(stepRoots)),
      };
      break;
    }
    case 'step': {
      const endpoint = endpointOf(flow, target.endpoint);
      const step = stepOf(endpoint, target.step);
      text = renderStep(map, endpoint, step, depth);
      json = {
        version: 2,
        ...(framework === undefined ? {} : { framework }),
        endpoint: endpoint.id,
        step,
        ...reachedFrom(map, stepRoots(step), depth),
      };
      break;
    }
    case 'function': {
      const card = functionOf(graph, target.name);
      const inputs = { features: everyFeature(), scopes: [], db: undefined, flow: undefined };
      // Where the function is used, whatever the configuration: the steps of the
      // framework's source (the hono source without one) and, without a
      // framework, the steps of the Next.js source too.
      const everything: { flow: OpFlow; framework?: string }[] = [
        { flow: resolveOpFlow(inputs, framework), ...(framework === undefined ? {} : { framework }) },
        ...(framework === undefined ? [{ flow: resolveOpFlow(inputs, 'nextjs'), framework: 'nextjs' }] : []),
      ];
      text = renderFunction(map, graph, card, { depth, callers: parsed.callers, everything });
      // The functions that call it, and the members whose implementations do.
      const callers = parsed.callers ? callersOf(card.id, graph) : undefined;
      const uses = everything.flatMap(({ flow: whole, framework: of }) => stepUses(whole, graph, of).get(card.id) ?? []);
      const generation = graphOfFunction(graph, card, map);
      const own = generation.functions[card.id] ?? card;
      const reached = reachedFrom(generation, [...own.calls, ...(own.members ?? [])], depth);
      json = {
        version: 2,
        ...(framework === undefined ? {} : { framework }),
        function: own,
        steps: uses.map((use) => ({
          endpoint: use.endpoint.id,
          step: use.step.id,
          as: use.as,
          ...(use.through === undefined ? {} : { through: use.through.id }),
          feature: use.step.feature ?? use.endpoint.feature ?? null,
          ...(use.framework === undefined ? {} : { framework: use.framework }),
        })),
        ...(callers === undefined ? {} : { callers: callers.map((caller) => ({ id: caller.id, ...('card' in caller ? {} : { implementations: caller.implementations.map(({ id }) => id) }) })) }),
        functions: { ...Object.fromEntries((callers ?? []).flatMap((caller) => ('card' in caller ? [[caller.id, caller.card]] : []))), ...reached.functions },
        members: { ...Object.fromEntries((callers ?? []).flatMap((caller) => ('member' in caller ? [[caller.id, caller.member]] : []))), ...reached.members },
      };
      break;
    }
  }
  const output = format === 'json' ? `${JSON.stringify(json, null, 2)}\n` : text;
  if (parsed.outputDir === undefined) {
    process.stdout.write(output);
    return;
  }
  const dir = dirname(parsed.outputDir);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(parsed.outputDir, output, 'utf-8');
  console.log(`Wrote ${parsed.outputDir}`);
}

function buildManifestFile(
  framework: string,
  features: OidcFeatureConfig,
  scopes: string[],
  db: DbKind | undefined,
  flow: FlowSelection | undefined,
  fapi2: boolean,
  files: readonly GeneratedFile[],
  leftovers: Readonly<Record<string, string>>,
): GeneratedFile {
  // No timestamp: the same inputs must keep producing byte-identical output.
  // steps / endpointOrder record what a --flow document rearranged (null when
  // the output follows the catalog), so `graph --format json` of the same
  // inputs plus these two fields reproduces the document. files is hashed
  // from the files as they are written, after --fapi2 configured them, and
  // keeps the hashes of the leftovers, so a later run lists them until the
  // user deletes them.
  const rearrangedSteps = flow !== undefined && Object.keys(flow.steps).length > 0 ? flow.steps : null;
  const catalogOrder = buildOpFlow({ features, scopes, ...(db === undefined ? {} : { db }) }).endpoints.map(
    (e) => e.id,
  );
  const endpointOrder =
    flow !== undefined && flow.endpointOrder.some((id, i) => id !== catalogOrder[i]) ? flow.endpointOrder : null;
  const manifest = {
    cliVersion: CLI_VERSION,
    ...(fapi2 ? { preset: 'fapi2' } : {}),
    framework,
    features,
    scopes,
    db: db ?? null,
    steps: rearrangedSteps,
    endpointOrder,
    files: sortedByPath({ ...leftovers, ...fileHashesOf(files) }),
  };
  return { path: MANIFEST_FILENAME, content: `${JSON.stringify(manifest, null, 2)}\n` };
}

const USER_OWNED_NOTE = '(yours; never overwritten)';

/** A file the user writes that is already there: generation leaves it alone. */
function isKeptUserFile(outputDir: string, file: GeneratedFile): boolean {
  return file.userOwned === true && existsSync(join(outputDir, file.path));
}

/**
 * Planned paths that already exist on disk, in generation order. A user-owned
 * file is never overwritten, so it never counts as one.
 */
function findExistingFiles(outputDir: string, files: GeneratedFile[]): string[] {
  return files
    .filter((file) => file.userOwned !== true)
    .map((file) => file.path)
    .filter((path) => existsSync(join(outputDir, path)));
}

function printOverwriteRefusal(outputDir: string, existingPaths: string[]): void {
  console.error(`Error: ${existingPaths.length} file(s) already exist in ${outputDir}:`);
  for (const path of existingPaths) {
    console.error(`  ${path}`);
  }
  console.error('');
  console.error('Re-run with --update to overwrite only the files you have not changed since they were');
  console.error('generated, with --force to overwrite them all, or use -o <dir> to generate into a new directory.');
  console.error('Tip: commit the generated files before overwriting so you can diff your changes.');
}

function printDryRunPlan(outputDir: string, files: GeneratedFile[], leftovers: readonly string[]): void {
  console.log(`Dry run: nothing was written. Planned output in ${outputDir}:`);
  for (const file of files) {
    if (isKeptUserFile(outputDir, file)) {
      console.log(`  Would keep: ${file.path} ${USER_OWNED_NOTE}`);
      continue;
    }
    const label = existsSync(join(outputDir, file.path)) ? 'Would overwrite' : 'Would create';
    console.log(`  ${label}: ${file.path}`);
  }
  printPlannedLeftovers(leftovers);
}

function printPlannedLeftovers(leftovers: readonly string[]): void {
  for (const path of leftovers) console.log(`  Would leave: ${path} (not part of the output any more; delete it yourself)`);
}

/**
 * List the files of an earlier run that are not part of the output any more:
 * the CLI does not delete them, and they may stop the project from compiling.
 * apply.ts held applyOidc() before the file of the framework did, so the entry
 * file of the project may still import it.
 */
function printLeftovers(leftovers: readonly string[], framework: string): void {
  if (leftovers.length === 0) return;
  console.log(`\n${leftovers.length} file(s) of an earlier run are not part of the output any more, by this version or by your options:`);
  for (const path of leftovers) console.log(`  ${path}`);
  console.log('Move the changes you made in them to the new files, then delete them: they may no longer compile.');
  if (leftovers.includes(PREVIOUS_FRAMEWORK_FILE)) {
    console.log(`applyOidc() is in ${framework}.ts now, no longer in ${PREVIOUS_FRAMEWORK_FILE}: import it from there in the file that starts your app.`);
  }
}

function writeGeneratedFiles(outputDir: string, files: GeneratedFile[]): void {
  for (const file of files) {
    if (isKeptUserFile(outputDir, file)) {
      console.log(`  Kept: ${file.path} ${USER_OWNED_NOTE}`);
      continue;
    }
    const fullPath = join(outputDir, file.path);
    const dir = dirname(fullPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const label = existsSync(fullPath) ? 'Overwritten' : 'Created';
    writeFileSync(fullPath, file.content, 'utf-8');
    console.log(`  ${label}: ${file.path}`);
  }
}

/** steps.config.ts in the output, from the output directory. */
function stepsConfigPathOf(framework: string): string {
  return `${framework === 'nextjs' ? '_oidc-provider/' : ''}${STEPS_CONFIG_FILENAME}`;
}

/**
 * The text of the steps.config.ts the user edited. None when there is no file,
 * or it is still as the CLI wrote it: then it is written again with the steps
 * of this generation, like any other generated file.
 */
function editedStepsConfig(outputDir: string, framework: string, recorded: Readonly<Record<string, string>>): string | undefined {
  const path = stepsConfigPathOf(framework);
  const fullPath = join(outputDir, path);
  if (!existsSync(fullPath)) return undefined;
  const text = readFileSync(fullPath, 'utf-8');
  return Object.hasOwn(recorded, path) && recorded[path] === fileHashOf(text) ? undefined : text;
}

/**
 * Refuse an update that would leave a function of steps.config.ts uncalled,
 * or its response unsent: the file that does it was changed, so --update does
 * not overwrite it, and what the user has there does not do it.
 */
function refuseUncalledSteps(outputDir: string, update: readonly PlannedUpdate[]): void {
  const files = update.map(({ file }) => file);
  const uncalled = update
    .filter((entry) => entry.action === 'keep-changed')
    .flatMap(({ file }) => {
      const text = readFileSync(join(outputDir, file.path), 'utf-8');
      return [...callsMissingFrom(text, file), ...answersMissingFrom(text, file, files)].map((code) => `  ${file.path}: ${code}`);
    });
  if (uncalled.length === 0) return;
  throw new Error(
    `${STEPS_CONFIG_FILENAME} needs code in files you changed, which --update does not overwrite:\n${uncalled.join('\n')}\n` +
      'Nothing was written. Move your changes out of those files (into functions of steps.config.ts, for one), delete them and run --update again,\n' +
      'or generate into another directory with -o <dir> and copy the code from there.',
  );
}

/** List what a kept steps.config.ts no longer has in common with the steps of this generation. */
function printStepChanges({ missing, gone }: StepChanges, framework: string): void {
  if (missing.length === 0 && gone.length === 0) return;
  console.log(`\nThe steps changed since you edited ${stepsConfigPathOf(framework)}, which was not overwritten:`);
  for (const { path, id, after } of missing) console.log(`  Add to '${path}': '${id}': [] (${after === undefined ? 'first' : `after '${after}'`})`);
  for (const { path, id } of gone) console.log(`  Remove from '${path}': '${id}'`);
}

const CHANGED_NOTE = '(changed since it was generated; not overwritten)';

function writeFileOf(outputDir: string, file: GeneratedFile): void {
  const fullPath = join(outputDir, file.path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, file.content, 'utf-8');
}

function printUpdatePlan(outputDir: string, update: readonly PlannedUpdate[], leftovers: readonly string[]): void {
  console.log(`Dry run: nothing was written. Planned update of ${outputDir}:`);
  for (const { file, action } of update) {
    if (action === 'create') console.log(`  Would create: ${file.path}`);
    else if (action === 'overwrite') console.log(`  Would update: ${file.path}`);
    else if (action === 'keep-yours') console.log(`  Would keep: ${file.path} ${USER_OWNED_NOTE}`);
    else if (action === 'keep-changed') console.log(`  Would keep: ${file.path} ${CHANGED_NOTE}`);
  }
  printPlannedLeftovers(leftovers);
  const upToDate = update.filter((entry) => entry.action === 'unchanged').length;
  console.log(`  ${upToDate} file(s) already up to date`);
}

/**
 * Write what --update decided: create the new files and overwrite the ones
 * the user has not changed, then list the ones they changed, which are kept,
 * and the ones of an earlier run that are not part of the output any more
 * (leftovers), which are not deleted.
 * The manifest is rewritten as on every generation: its hashes are of what
 * this version generates, also for the kept files, so a later --update keeps
 * them until they match.
 */
function writeUpdate(
  outputDir: string,
  update: readonly PlannedUpdate[],
  leftovers: readonly string[],
  manifest: GeneratedFile,
  framework: string,
): void {
  for (const { file, action } of update) {
    if (action === 'create' || action === 'overwrite') {
      writeFileOf(outputDir, file);
      console.log(`  ${action === 'create' ? 'Created' : 'Updated'}: ${file.path}`);
    } else if (action === 'keep-yours') {
      console.log(`  Kept: ${file.path} ${USER_OWNED_NOTE}`);
    }
  }
  const manifestLabel = existsSync(join(outputDir, manifest.path)) ? 'Updated' : 'Created';
  writeFileOf(outputDir, manifest);
  console.log(`  ${manifestLabel}: ${manifest.path}`);

  const count = (action: PlannedUpdate['action']): number => update.filter((entry) => entry.action === action).length;
  console.log(
    `\nDone! Updated ${outputDir}: ${count('create')} created, ${count('overwrite')} updated, ` +
      `${count('unchanged')} already up to date`,
  );
  printLeftovers(leftovers, framework);
  const changed = update.filter((entry) => entry.action === 'keep-changed');
  if (changed.length === 0) return;
  console.log(`\n${changed.length} file(s) you changed were not overwritten:`);
  for (const { file } of changed) console.log(`  ${file.path}`);
  console.log('To see what this version generates for them, generate into another directory with -o <dir> and compare.');
  console.log('To take the generated version of one of them, delete it and run --update again.');
}

/**
 * The screens are generated as hono/jsx (the views.tsx and page.tsx files of
 * the endpoints and features), for Express and Fastify too. Say which compiler
 * options that needs.
 */
function printHonoJsxNotes(): void {
  console.log(
    '\nThe screens (the .tsx files) use hono/jsx. Enable JSX in tsconfig.json:\n' +
      '  "jsx": "react-jsx", "jsxImportSource": "hono/jsx"',
  );
}

type PatchEntryFileResult =
  | { status: 'patched' }
  | { status: 'import-updated' }
  | { status: 'already-patched' }
  | { status: 'missing-placeholders'; missing: string[] };

/** What `setup` prints before the path of the entry file. */
const PATCH_MESSAGES = {
  patched: 'Patched',
  'import-updated': 'Updated the import of applyOidc()',
  'already-patched': 'Already patched (no changes)',
} as const;

/**
 * A previous `setup` run consumed both placeholders, so re-running it must be
 * recognised by the wiring it produced rather than by the placeholders.
 */
function isAlreadyPatched(content: string): boolean {
  const hasApplyOidcImport = /import\s*\{[^}]*\bapplyOidc\b[^}]*\}\s*from/.test(content);
  return hasApplyOidcImport && content.includes(APPLY_OIDC_CALL);
}

/** The file of the output that held applyOidc() before the file of the framework did. */
const PREVIOUS_FRAMEWORK_FILE = 'apply.ts';

/**
 * The entry file with its import of applyOidc() from apply.js, which an
 * earlier version of the CLI wrote, turned to the file of the framework; the
 * same content when it imports it from anywhere else.
 */
function withCurrentImport(content: string, importPath: string, framework: string): string {
  return content.replace(
    /(import\s*\{[^}]*\bapplyOidc\b[^}]*\}\s*from\s*)(['"])([^'"]*)\/apply(\.[jt]s)?\2/g,
    (statement, head: string, quote: string, directory: string, extension = '') =>
      directory === importPath ? `${head}${quote}${directory}/${framework}${extension}${quote}` : statement,
  );
}

/**
 * Wire the generated OP into an existing entry file. The file is written only
 * when both placeholders are present: a partial replacement would either leave
 * the OP unmounted or write `applyOidc(app);` without its import, which breaks
 * the user's entry file. Both cases are reported to the caller instead.
 */
function patchEntryFile(entryFilePath: string, outputDir: string, framework: string): PatchEntryFileResult {
  const entryDir = dirname(resolve(entryFilePath));
  const resolvedOutput = resolve(outputDir);
  const relPath = relative(entryDir, resolvedOutput);
  const importPath = relPath.startsWith('.') ? relPath : `./${relPath}`;
  // The one file of the output that knows the framework: hono.ts, express.ts or fastify.ts.
  const applyImportPath = `${importPath}/${framework}.js`;

  const content = readFileSync(entryFilePath, 'utf-8');
  const hasImportPlaceholder = content.includes(IMPORT_PLACEHOLDER);
  const hasSetupPlaceholder = content.includes(SETUP_PLACEHOLDER);

  if (!hasImportPlaceholder || !hasSetupPlaceholder) {
    const updated = withCurrentImport(content, importPath, framework);
    if (!hasImportPlaceholder && !hasSetupPlaceholder && updated !== content) {
      writeFileSync(entryFilePath, updated, 'utf-8');
      return { status: 'import-updated' };
    }
    if (isAlreadyPatched(content)) {
      return { status: 'already-patched' };
    }
    const missing: string[] = [];
    if (!hasImportPlaceholder) missing.push(IMPORT_PLACEHOLDER);
    if (!hasSetupPlaceholder) missing.push(SETUP_PLACEHOLDER);
    return { status: 'missing-placeholders', missing };
  }

  // Replacer functions keep `$&` and friends in the resolved path literal.
  const patched = content
    .replace(IMPORT_PLACEHOLDER, () => `import { applyOidc } from '${applyImportPath}';`)
    .replace(SETUP_PLACEHOLDER, () => APPLY_OIDC_CALL);
  writeFileSync(entryFilePath, patched, 'utf-8');
  return { status: 'patched' };
}

function printMissingPlaceholderError(
  entryFilePath: string,
  outputDir: string,
  framework: string,
  missing: string[],
): void {
  console.error(`Error: Entry file is missing the required OIDC placeholders: ${entryFilePath}`);
  for (const placeholder of missing) {
    console.error(`  Missing: ${placeholder}`);
  }
  console.error('');
  console.error('Add both placeholder comments to the entry file and re-run `setup`:');
  console.error(`  ${IMPORT_PLACEHOLDER}`);
  console.error(`  ${ENTRY_APP_EXAMPLES[framework] ?? DEFAULT_ENTRY_APP_EXAMPLE}`);
  console.error(`  ${SETUP_PLACEHOLDER}`);
  console.error('');
  console.error(`Generated files are in ${outputDir}, but the entry file was not patched.`);
}

export function run(args: string[]): void {
  const parsed = parseArgs(args);

  if (parsed.help || !parsed.command) {
    printUsage();
    return;
  }

  if (parsed.fapi2) {
    try {
      if (parsed.flow !== undefined) throw new Error('--fapi2 cannot be combined with --flow');
      selectFapi2Features(parsed.enable, parsed.disable);
    } catch (error) {
      console.error(String(error));
      process.exitCode = 1;
      return;
    }
  }

  if (parsed.command === 'graph' || parsed.command === 'explain') {
    try {
      if (parsed.command === 'graph') runGraph(parsed);
      else runExplain(parsed);
    } catch (error) {
      if (error instanceof Error) {
        console.error(`Error: ${error.message}`);
      }
      process.exitCode = 1;
    }
    return;
  }

  if (parsed.command !== 'generate' && parsed.command !== 'setup') {
    console.error(`Unknown command: ${parsed.command}`);
    printUsage();
    process.exitCode = 1;
    return;
  }
  const outputDir = parsed.outputDir ?? './oidc-provider';

  if (parsed.update && parsed.force) {
    console.error('Error: --update cannot be combined with --force, which overwrites the files you changed too');
    process.exitCode = 1;
    return;
  }

  if (!parsed.framework) {
    console.error('Error: Framework name is required.');
    printUsage();
    process.exitCode = 1;
    return;
  }

  if (parsed.command === 'setup' && SETUP_UNSUPPORTED_FRAMEWORKS.has(parsed.framework)) {
    console.error(
      'Error: setup is not supported for Next.js. Use: maronn-oidc generate nextjs --output ./src/app',
    );
    process.exitCode = 1;
    return;
  }

  if (parsed.command === 'setup' && !existsSync(parsed.entryFile)) {
    console.error(`Error: Entry file not found: ${parsed.entryFile}`);
    process.exitCode = 1;
    return;
  }

  try {
    const { features, scopes, db, flow } = resolveGenerationInputs(parsed);
    const recorded = readRecordedHashes(join(outputDir, MANIFEST_FILENAME));
    const stepsConfig = editedStepsConfig(outputDir, parsed.framework, recorded);
    const result = generate({
      framework: parsed.framework,
      outputDir,
      features,
      scopes,
      db,
      ...(flow === undefined ? {} : { steps: flow.steps, endpointOrder: flow.endpointOrder }),
      ...(stepsConfig === undefined ? {} : { stepsConfig }),
    });
    if (parsed.fapi2) configureFapi2(result.files, features);
    const update = parsed.update ? planUpdate(outputDir, result.files, recorded) : undefined;
    if (update !== undefined) refuseUncalledSteps(outputDir, update);
    const leftoverHashes = leftoversOf(outputDir, result.files, recorded);
    const leftovers = Object.keys(leftoverHashes);
    const manifestFile = buildManifestFile(result.framework, features, scopes, db, flow, parsed.fapi2, result.files, leftoverHashes);
    const plannedFiles = [...result.files, manifestFile];

    if (parsed.dryRun) {
      if (update === undefined) printDryRunPlan(outputDir, plannedFiles, leftovers);
      else printUpdatePlan(outputDir, update, leftovers);
      printStepChanges(result.stepChanges, result.framework);
      return;
    }

    // Only user-facing files arm the guard: the manifest is machine-written
    // and is refreshed on every generation, --force or not. --update needs no
    // guard: it overwrites only the files the user has not changed.
    const existingPaths = update === undefined ? findExistingFiles(outputDir, result.files) : [];
    if (existingPaths.length > 0 && !parsed.force) {
      printOverwriteRefusal(outputDir, existingPaths);
      process.exitCode = 1;
      return;
    }

    console.log(`\n${update === undefined ? 'Generating' : 'Updating'} ${result.framework} OIDC Provider code...\n`);
    const disabledFeatures = AVAILABLE_FEATURES.filter(
      (name) => parsed.disable.includes(name),
    );
    if (disabledFeatures.length > 0) {
      console.log(`Disabled features: ${disabledFeatures.join(', ')}\n`);
    }
    const enabledExperimental = EXPERIMENTAL_FEATURES.filter((name) =>
      parsed.enable.includes(name),
    );
    if (enabledExperimental.length > 0) {
      console.log(`Experimental features enabled: ${enabledExperimental.join(', ')}`);
      console.log(
        `Warning: experimental features are provided by ${EXPERIMENTAL_PACKAGE} and their APIs may change in a breaking way.\n`,
      );
    }
    const enabledExtensions = EXTENSION_FEATURES.filter((name) => parsed.enable.includes(name));
    if (enabledExtensions.length > 0) {
      console.log(`Extension features enabled: ${enabledExtensions.join(', ')}`);
      for (const name of enabledExtensions) {
        console.log(EXTENSION_NOTES[name]);
      }
    }
    if (scopes.length > 0) {
      console.log(`Custom scopes: ${scopes.join(', ')}`);
      console.log(
        'A scope that was not declared is now rejected with invalid_scope. Write per-End-User\n' +
          'filtering in resolveGrantableScopes() (scopes.ts); it is already wired into every step\n' +
          'that decides a grant.\n',
      );
    }
    const dbDir = result.framework === 'nextjs' ? '_oidc-provider/db' : 'db';
    if (db) {
      console.log(dbGuidance(db, dbDir, result.framework).summary);
    }
    if (update === undefined) {
      // Decided before writing: a user-owned file created by this run is not "kept".
      const keptCount = plannedFiles.filter((file) => isKeptUserFile(outputDir, file)).length;
      writeGeneratedFiles(outputDir, plannedFiles);
      console.log(`\nDone! Generated ${plannedFiles.length - keptCount} files in ${outputDir}`);
      printLeftovers(leftovers, result.framework);
    } else {
      writeUpdate(outputDir, update, leftovers, manifestFile, result.framework);
    }
    printStepChanges(result.stepChanges, result.framework);
    if (result.framework !== 'nextjs') {
      printHonoJsxNotes();
    }

    if (parsed.command === 'setup') {
      console.log(`\nPatching entry file...`);
      const patchResult = patchEntryFile(parsed.entryFile, outputDir, parsed.framework);
      if (patchResult.status === 'missing-placeholders') {
        printMissingPlaceholderError(
          parsed.entryFile,
          outputDir,
          parsed.framework,
          patchResult.missing,
        );
        process.exitCode = 1;
        return;
      }
      console.log(`  ${PATCH_MESSAGES[patchResult.status]}: ${parsed.entryFile}`);
      const setupSteps = [
        'Provide runtime config, signing keys, and client resolvers from env/DB/KV',
        db ? dbGuidance(db, `${outputDir}/db`).step : MEMORY_STORES_STEP,
        REGISTER_STEP,
        ...(featurePackagesOf(features).includes(EXPERIMENTAL_PACKAGE)
          ? [`Install the experimental package: pnpm add ${EXPERIMENTAL_PACKAGE}`]
          : []),
        ...(features.googleLogin
          ? [
              `Install the Google login extension: pnpm add ${featurePackagesOf(features)
                .filter((name) => name !== EXPERIMENTAL_PACKAGE)
                .join(' ')}`,
            ]
          : []),
        'Start the server',
      ];
      console.log(`\nNext steps:`);
      setupSteps.forEach((step, index) => {
        const isLast = index === setupSteps.length - 1;
        console.log(`  ${index + 1}. ${step}${isLast ? '\n' : ''}`);
      });
    } else {
      const installCommand = installCommandOf(result.framework, features);
      // Next.js reads its configuration from the environment in
      // _oidc-provider/provider.ts and its data from _oidc-provider/db.
      const nextSteps =
        result.framework === 'nextjs'
          ? [
              'Configure the OP with environment variables: OIDC_ISSUER (see _oidc-provider/provider.ts)',
              db === 'kv'
                ? `${dbDir}/instance.ts runs on Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set, and on node:sqlite (.data/oidc.sqlite) otherwise`
                : db
                  ? dbGuidance(db, dbDir).step
                  : 'The data is kept in memory (_oidc-provider/db): generate with --db kv (Upstash Redis on Vercel) or --db sql to keep it',
              'Register your clients and users with registerClient() and registerUser() of _oidc-provider/db (instrumentation.ts runs once when the server starts)',
              'Load a fixed signing key in _oidc-provider/provider.ts before running more than one instance',
              `Install dependencies: ${installCommand}`,
              'Start the server: next dev',
            ]
          : [
              'Provide runtime config, signing keys, and client resolvers from env/DB/KV',
              db ? dbGuidance(db, dbDir).step : MEMORY_STORES_STEP,
              REGISTER_STEP,
              `Install dependencies: ${installCommand}`,
              'Start the server',
            ];
      console.log(`\nNext steps:`);
      nextSteps.forEach((step, index) => {
        const isLast = index === nextSteps.length - 1;
        console.log(`  ${index + 1}. ${step}${isLast ? '\n' : ''}`);
      });
    }
  } catch (error) {
    if (error instanceof Error) {
      console.error(`Error: ${error.message}`);
    }
    process.exitCode = 1;
  }
}

// Run CLI when executed directly
const cliArgs = process.argv.slice(2);
if (cliArgs.length > 0 || process.argv[1]?.includes('maronn-oidc')) {
  run(cliArgs);
}
