import { describe, expect, it } from 'vitest';
import { buildOpMap, callersOf, endpointOf, functionOf, graphOfFunction, graphOfGeneration, reachedFrom, stepOf, stepRoots, stepUses } from '../explain/map.js';
import { renderEndpoint, renderFunction, renderOverview, renderStep } from '../explain/text.js';
import type { FunctionCard } from '../extract/graph.js';
import { identifiersIn } from '../extract/source.js';
import { readCodeGraph } from '../extract/templates.js';
import { buildOpFlow } from '../flow/build.js';
import { applyFlowSelection, resolveFlowSelection } from '../flow/flow-file.js';
import { annotateFlowModules } from '../flow/modules.js';
import { generate } from '../generator.js';
import { DEFAULT_FEATURES, FEATURE_CONFIG_KEYS, type OidcFeatureConfig } from '../registry.js';

const FRAMEWORKS = ['hono', 'express', 'fastify', 'nextjs'];
const EVERYTHING = Object.fromEntries(FEATURE_CONFIG_KEYS.map((key) => [key, true])) as unknown as OidcFeatureConfig;

const graph = readCodeGraph();
const flow = buildOpFlow({ features: DEFAULT_FEATURES });
const map = buildOpMap({ flow, graph, frameworks: FRAMEWORKS });

describe('buildOpMap', () => {
  it('should keep the functions the steps reach, down to core, and no other', () => {
    expect(map.functions['hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient']).toBeDefined();
    expect(map.functions['core:client-auth.ts#timingSafeEqual'] ?? map.functions['core:crypto-utils.ts#timingSafeEqual']).toBeDefined();
    // Not reached from any step of the default configuration: a function of an experimental package.
    expect(Object.values(map.functions).some((card) => card.package === 'experimental')).toBe(false);
  });

  it('should say which flag turns each feature on or off and which endpoints it adds', () => {
    const par = map.features.find((feature) => feature.id === 'par');
    expect(par).toMatchObject({ enabled: false, flag: '--enable par', endpoints: ['par'], tier: 'extension' });
    const logout = map.features.find((feature) => feature.id === 'rp-initiated-logout');
    expect(logout).toMatchObject({ enabled: false, flag: '--enable rp-initiated-logout', endpoints: ['logout'], tier: 'extension', packages: [] });
    const introspection = map.features.find((feature) => feature.id === 'introspection');
    expect(introspection).toMatchObject({ enabled: true, flag: '--disable introspection', endpoints: ['introspection'] });
  });

  it('should list the four commands with explain among them', () => {
    expect(map.commands.map((command) => command.name)).toEqual(['generate', 'setup', 'graph', 'explain']);
  });
});

describe('reachedFrom', () => {
  it('should stop at the depth asked for', () => {
    const step = stepOf(endpointOf(flow, 'token'), 'authenticate-client');
    const one = reachedFrom(graph, [step.functionId as string], 1);
    expect(Object.keys(one.functions)).toContain('core:client-auth.ts#extractClientCredentials');
    expect(Object.keys(one.functions)).not.toContain('core:client-auth.ts#validateSingleClientAuthMethod');
    const two = reachedFrom(graph, [step.functionId as string], 2);
    expect(Object.keys(two.functions)).toContain('core:client-auth.ts#validateSingleClientAuthMethod');
  });

  it('should go on through the implementations of a member', () => {
    const reached = reachedFrom(graph, ['hono:oidc-provider/store.ts#AccessTokenStorage.set'], 1);
    expect(Object.keys(reached.members)).toContain('hono:oidc-provider/store.ts#AccessTokenStorage.set');
    expect(Object.keys(reached.functions)).toContain('hono:oidc-provider/db/kv/database.ts#writeRecord');
  });
});

// What the steps and the contributions of the features named by hand (`calls`) before the types told it.
describe('the calls of the steps through interfaces', () => {
  const cases: [endpoint: string, step: string, target: string][] = [
    ['authorize', 'reuse-session', 'ConsentResolver.hasConsent'],
    ['authorize', 'issue-authorization-code', 'GrantAwareConsentResolver.recordGrant'],
    ['authorize', 'issue-authorization-code', 'issueImplicitTokens'],
    ['authorize', 'issue-authorization-code', 'issueHybridTokens'],
    ['login', 'describe-login-screen', 'buildGoogleSignIn'],
    ['login', 'authenticate-user', 'LoginMethod.authenticate'],
    ['consent', 'record-consent', 'ConsentResolver.recordConsent'],
    ['consent', 'record-consent', 'GrantAwareConsentResolver.recordGrant'],
    ['consent', 'build-authorization-response', 'buildFragmentResponseUrl'],
    ['token', 'validate-certificate-grant-binding', 'RefreshTokenStorage.get'],
    ['token', 'validate-dpop-grant-binding', 'AuthorizationCodeStorage.get'],
    ['token', 'validate-dpop-grant-binding', 'RefreshTokenStorage.get'],
    ['device', 'submit-decision', 'ConsentResolver.recordConsent'],
    ['device', 'submit-decision', 'GrantAwareConsentResolver.recordGrant'],
    ['ciba', 'submit-decision', 'ConsentResolver.recordConsent'],
    ['ciba', 'submit-decision', 'GrantAwareConsentResolver.recordGrant'],
    ['logout', 'process-end-session-request', 'ClientResolver.findClient'],
    ['logout', 'process-end-session-request', 'BrowserSessionStorage.get'],
    ['check-session', 'check-message-origin', 'ClientResolver.findClient'],
    // Through the hooks the features declare with defineFeature().
    ['discovery', 'build-metadata', 'Feature.discovery'],
    ['logout', 'process-end-session-request', 'notifyBackchannelLogout'],
    // Through a function that is called where it is written.
    ['token', 'authenticate-client', 'fetchClientJwkSet'],
  ];
  const everything = ['hono', 'nextjs'].map((framework) => {
    const whole = buildOpFlow({ features: EVERYTHING, framework });
    return { framework, whole, map: buildOpMap({ flow: whole, graph, framework, frameworks: FRAMEWORKS }) };
  });

  it.each(cases)('should lead from %s/%s to %s', (endpoint, step, target) => {
    for (const { framework, whole, map: wholeMap } of everything) {
      const reached = reachedFrom(wholeMap, stepRoots(stepOf(endpointOf(whole, endpoint), step)));
      const names = [...Object.values(reached.functions).map((card) => card.name), ...Object.values(reached.members).map((member) => `${member.type}.${member.member}`)];
      expect(names, framework).toContain(target);
    }
  });

  it('should keep only the implementations the generation has', () => {
    const implementations = (options: Parameters<typeof buildOpFlow>[0]) => {
      const generated = buildOpFlow(options);
      const { members } = buildOpMap({ flow: generated, graph, frameworks: FRAMEWORKS, ...(options.framework === undefined ? {} : { framework: options.framework }) });
      return members['core:authorization-request.ts#ClientResolver.findClient']?.implementations.map((implementation) => implementation.file);
    };
    expect(implementations({ features: DEFAULT_FEATURES })).toEqual(['hono:oidc-provider/db/memory/clients.ts']);
    expect(implementations({ features: DEFAULT_FEATURES, db: 'kv' })).toEqual(['hono:oidc-provider/db/kv/clients.ts']);
    expect(implementations({ features: DEFAULT_FEATURES, framework: 'nextjs' })).toEqual(['nextjs:app/_oidc-provider/db/memory/clients.ts']);
    expect(implementations({ features: { ...DEFAULT_FEATURES, dynamicClientRegistration: true } })).toContain('hono:oidc-provider/features/dynamic-client-registration/store.ts');
  });

  it('should leave no member of a store or a resolver without an implementation, in any db kind', () => {
    // What the application, the configuration or the runtime gives: the databases, the options of applyOidc() and the values of a feature's config.ts.
    const given = /^(KvDatabase|SqlDatabase|ClientJwksUriLoadOptions|OidcProviderOptions|ProviderEdge|DynamicClientRegistrationConfig|BuildRegisteredClientOptions|PushedAuthorizationRequestContext|WagDraft02RegistrationConfig)\./;
    for (const framework of ['hono', 'nextjs']) {
      for (const db of [undefined, 'kv', 'sql'] as const) {
        const whole = buildOpFlow({ features: EVERYTHING, framework, ...(db === undefined ? {} : { db }) });
        const { members } = buildOpMap({ flow: whole, graph, framework, frameworks: FRAMEWORKS });
        const without = Object.values(members).filter((member) => member.implementations.length === 0).map((member) => `${member.type}.${member.member}`);
        expect(without.filter((name) => !given.test(name)), `${framework} ${db}`).toEqual([]);
      }
    }
  });

  it('should name the member a step calls a function through', () => {
    const uses = stepUses(buildOpFlow({ features: EVERYTHING }), graph).get('hono:oidc-provider/features/google-login/login-method.ts#buildGoogleSignIn');
    expect(uses?.map((use) => [use.endpoint.id, use.step.id, use.through?.id])).toContainEqual(['login', 'describe-login-screen', 'hono:oidc-provider/endpoints/login/login-method.ts#LoginMethod.describe']);
  });
});

describe('the function of a step', () => {
  // A step of a feature may run the function of a step of another endpoint, which its file only exports again.
  it('should be in the graph for every step, and the flow should name what it calls in the generation', () => {
    const missing: string[] = [];
    for (const framework of ['hono', 'nextjs']) {
      for (const features of [DEFAULT_FEATURES, EVERYTHING]) {
        for (const db of [undefined, 'kv', 'sql'] as const) {
          const whole = buildOpFlow({ features, framework, ...(db === undefined ? {} : { db }) });
          const { functions } = buildOpMap({ flow: whole, graph, framework, frameworks: FRAMEWORKS });
          for (const endpoint of whole.endpoints) {
            for (const step of endpoint.steps) {
              const card = step.functionId === undefined ? undefined : functions[step.functionId];
              if (card === undefined || JSON.stringify([card.calls, card.members]) !== JSON.stringify([step.calls, step.members])) missing.push(`${framework} ${db}: ${endpoint.id}/${step.id}`);
            }
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('should be that of the other endpoint for a step whose file exports it again', () => {
    const shared = 'hono:oidc-provider/endpoints/discovery/steps/build-metadata.ts#buildDiscoveryMetadata';
    expect(stepOf(endpointOf(flow, 'authorization-server-metadata'), 'build-metadata')).toMatchObject({ functionId: shared, calls: stepOf(endpointOf(flow, 'discovery'), 'build-metadata').calls });
    expect(stepUses(flow, graph).get(shared)?.map((use) => `${use.endpoint.id}/${use.step.id}`).sort()).toEqual(['authorization-server-metadata/build-metadata', 'discovery/build-metadata']);
  });
});

describe('graphOfFunction', () => {
  /** What a function calls, as `explain fn` shows it: the ids of the functions, and the files that implement each member. */
  const seen = (name: string, options: Partial<Parameters<typeof buildOpFlow>[0]> = {}) => {
    const card = functionOf(graph, name);
    const generation = graphOfFunction(graph, card, buildOpMap({ flow: buildOpFlow({ features: DEFAULT_FEATURES, ...options }), graph, frameworks: FRAMEWORKS }));
    const own = generation.functions[card.id];
    return {
      calls: own?.calls ?? [],
      places: (own?.members ?? []).map((id) => [id.split('#')[1], generation.members[id]?.implementations.map((place) => place.id.split('#')[1]?.split('/')[0])]),
    };
  };

  it('should give a function no step reaches the implementations of the features of the map', () => {
    expect(seen('hono:applyContextOf').places).toEqual([['Feature.context', ['introspection', 'revocation']]]);
    expect(seen('hono:applyContextOf', { features: { ...DEFAULT_FEATURES, introspection: false } }).places).toEqual([['Feature.context', ['revocation']]]);
    expect(seen('nextjs:applyContextOf', { features: { ...DEFAULT_FEATURES, introspection: false } }).places).toEqual([['Feature.context', ['revocation']]]);
  });

  it('should call the functions of the db kind asked for', () => {
    const stores = (db?: 'kv' | 'sql') => seen('hono:resolveProviderStores', db === undefined ? {} : { db }).calls.map((id) => id.slice('hono:oidc-provider/'.length));
    expect(stores()).toEqual(['db/memory/stores.ts#createProviderStores', 'db/memory/database.ts#createDatabase']);
    expect(stores('sql')).toEqual(['db/sql/stores.ts#createProviderStores', 'db/sql/instance.ts#createDatabase']);
    expect(stores('kv')).toEqual(['db/kv/stores.ts#createProviderStores', 'db/kv/instance.ts#createDatabase']);
  });

  it('should name what calls the function of any db kind, as the app calls the one of the kind it runs', () => {
    const callers = (id: string) => callersOf(id, graph).map((caller) => caller.id.split('#')[1]);
    for (const [source, directory] of [['hono', 'oidc-provider'], ['nextjs', 'app/_oidc-provider']]) {
      for (const kind of ['memory', 'kv', 'sql'] as const) {
        const id = `${source}:${directory}/db/${kind}/users.ts#registerUser`;
        expect([id, callers(id)]).toEqual([id, ['registerDevelopmentUsers']]);
        const generation = graphOfGeneration(graph, buildOpFlow({ features: DEFAULT_FEATURES, framework: source as string, ...(kind === 'memory' ? {} : { db: kind }) }), source);
        const registering = generation.functions[`${source}:${directory}/development.ts#registerDevelopmentUsers`];
        expect(registering?.calls).toContain(id);
        expect(generation.functions[id]?.calledBy).toEqual([registering?.id]);
      }
    }
  });

  /** The selection of a flow document without some steps of the default generation, and the map of it. */
  const without = (removed: Record<string, string[]>, framework = 'hono') => {
    const whole = buildOpFlow({ features: DEFAULT_FEATURES, framework });
    const selection = resolveFlowSelection({ ...whole, endpoints: whole.endpoints.map((endpoint) => ({ ...endpoint, steps: endpoint.steps.filter((step) => !(removed[endpoint.id] ?? []).includes(step.id)) })) });
    return { selection, map: buildOpMap({ flow: applyFlowSelection(whole, selection), graph, frameworks: FRAMEWORKS, framework }) };
  };

  it.each([
    ['hono', ['authenticate-silently', 'reuse-session']],
    ['nextjs', ['authenticate-silently', 'reuse-session']],
    ['hono', ['authenticate-silently', 'reuse-session', 'issue-authorization-code']],
    ['nextjs', ['authenticate-silently', 'reuse-session', 'issue-authorization-code']],
  ])('should give the pipeline the calls the generated one has: %s without %s', (framework, removed) => {
    const { selection, map } = without({ authorize: removed }, framework);
    const card = functionOf(graph, `${framework}:processAuthorizationRequest`);
    const { files } = generate({ framework, outputDir: '.', features: selection.features, steps: selection.steps });
    const pipeline = files.find((file) => file.source === `${card.package}:${card.module}`);
    const names = identifiersIn(pipeline?.content ?? '');
    const calls = graphOfFunction(graph, card, map).functions[card.id]?.calls ?? [];
    expect(calls).toEqual(card.calls.filter((id) => names.has(graph.functions[id]?.name ?? '')));
    expect([calls.length > 10, calls.some((id) => id.endsWith('#sessionRequestInputOf')), calls.some((id) => id.endsWith('#issueAuthorizationCodeResponse'))]).toEqual([true, false, false]);
  });

  it('should leave out the functions of the steps a flow document removed', () => {
    const { map } = without({ token: ['resolve-acr-amr', 'issue-id-token'], authorize: ['reuse-session'] });
    const calls = (id: string) => (graphOfFunction(graph, graph.functions[id] as FunctionCard, map).functions[id]?.calls ?? []).map((called) => called.split('#')[1]);
    const token = calls('hono:oidc-provider/endpoints/token/pipeline.ts#token');
    expect([token.includes('issueAccessToken'), token.includes('resolveTokenAcrAmr'), token.includes('issueIdToken')]).toEqual([true, false, false]);
    // A step another step still calls stays in the output.
    const authorize = calls('hono:oidc-provider/endpoints/authorize/pipeline.ts#processAuthorizationRequest');
    expect([authorize.includes('issueAuthorizationCodeResponse'), authorize.includes('reuseExistingSession')]).toEqual([true, false]);
    // What the step itself calls is shown all the same.
    expect(calls('hono:oidc-provider/endpoints/token/steps/resolve-acr-amr.ts#resolveTokenAcrAmr')).toContain('resolveAcrAmr');
    const { members } = graphOfFunction(graph, functionOf(graph, 'core:resolveAcrAmr'), map);
    expect(members['core:token-response.ts#ResolveAcrAmrInput.acrResolver']?.implementations.map(({ function: of }) => of?.split('#')[1])).not.toContain('resolveTokenAcrAmr');
  });

  it.each([undefined, 'hono', 'express', 'fastify', 'nextjs'])('should show a function of the file of any framework with what that file calls, in a map of %s', (framework) => {
    const of = framework === undefined ? {} : { framework };
    const map = buildOpMap({ flow: buildOpFlow({ features: DEFAULT_FEATURES, ...of }), graph, frameworks: FRAMEWORKS, ...of });
    for (const module of ['web/express.ts', 'web/fastify.ts', 'oidc-provider/hono.ts']) {
      const id = `hono:${module}#applyOidc`;
      const own = (calls: readonly string[] = []) => calls.filter((called) => called.startsWith(`hono:${module}#`));
      expect([id, own(graphOfFunction(graph, graph.functions[id] as FunctionCard, map).functions[id]?.calls)]).toEqual([id, own(graph.functions[id]?.calls)]);
      expect(own(graph.functions[id]?.calls).length).toBeGreaterThan(0);
    }
  });

  it('should show a function of a db kind or of a feature the map leaves out in a generation that has it', () => {
    expect(seen('hono:readRecord').places).toEqual(seen('hono:readRecord', { db: 'kv' }).places);
    expect(seen('hono:readRecord').places.map(([member]) => member)).toEqual(['KvDatabase.get']);
    expect(seen('hono:googleViews').calls).toEqual(['hono:oidc-provider/features/google-login/views.tsx#defaultGoogleSignInButton']);
  });
});

describe('stepUses', () => {
  it('should find the step whose function a card is, and the steps that call it', () => {
    const uses = stepUses(flow, graph);
    const own = uses.get('hono:oidc-provider/endpoints/token/steps/authenticate-client.ts#authenticateTokenClient');
    expect(own?.map((use) => [use.endpoint.id, use.step.id, use.as])).toEqual([['token', 'authenticate-client', 'function']]);
    const called = uses.get('core:client-auth.ts#validateClientAuthMethod')?.map((use) => `${use.endpoint.id}/${use.step.id}`);
    expect(called).toContain('token/authenticate-client');
    expect(called).toContain('introspection/authenticate-client');
    // OIDC Core 1.0 §9: the steps share the check of the credential, private_key_jwt included.
    const verified = uses.get('hono:oidc-provider/client-auth.ts#verifyPresentedClientCredential')?.map((use) => `${use.endpoint.id}/${use.step.id}`);
    expect(verified).toContain('token/authenticate-client');
    expect(verified).toContain('introspection/authenticate-client');
  });
});

describe('functionOf', () => {
  it('should resolve a bare name that is unique', () => {
    expect(functionOf(graph, 'verifyClientSecret').id).toBe('core:client-auth.ts#verifyClientSecret');
  });

  it('should ask for the root when a name is in both apps', () => {
    expect(() => functionOf(graph, 'issueImplicitTokens')).toThrow('names 2 functions');
    expect(functionOf(graph, 'hono:issueImplicitTokens').package).toBe('hono');
  });

  it('should name the roots in the error for an unknown function', () => {
    expect(() => functionOf(graph, 'nope')).toThrow('Unknown function "nope"');
  });
});

describe('renderOverview', () => {
  const text = renderOverview(map);

  it('should list the commands, the frameworks and the endpoints of the configuration', () => {
    expect(text).toContain('maronn-oidc generate <framework>');
    expect(text).toContain('Frameworks: hono, express, fastify, nextjs');
    expect(text).toMatch(/token\s+POST \/token\s+トークンエンドポイント\s+\d+ steps/);
  });

  it('should name the flag of an endpoint a feature adds, on and off', () => {
    expect(text).toContain('(--disable introspection)');
    expect(text).toMatch(/--enable par\s+par/);
  });
});

describe('renderEndpoint', () => {
  it('should list the steps in pipeline order with their function and the names of their calls', () => {
    const text = renderEndpoint(map, endpointOf(flow, 'token'));
    expect(text).toContain('POST /token  トークンエンドポイント');
    expect(text).toMatch(/1\. \[parse-request\] トークンリクエストを解析する/);
    expect(text).toMatch(/2\. \[authenticate-client\][^\n]*\n\s+authenticateTokenClient\(\)[^\n]*\n[^\n]*\n\s+calls: extractClientCredentials, resolveAuthenticatedTokenClient, validateClientAuthMethod, verifyPresentedClientCredential/);
  });

  it('should name the members of interfaces a step calls after its functions', () => {
    const text = renderEndpoint(map, endpointOf(flow, 'consent'));
    expect(text).toContain('calls: recordLoggedInClient, ConsentResolver.recordConsent, GrantAwareConsentResolver.recordGrant, AuthSessionStorage.delete');
  });
});

describe('renderStep', () => {
  const endpoint = endpointOf(flow, 'token');
  const step = stepOf(endpoint, 'authenticate-client');

  it('should draw the function of the step and the tree of its calls to the depth asked for', () => {
    const one = renderStep(map, endpoint, step, 1);
    expect(one).toContain('authenticateTokenClient()  hono oidc-provider/endpoints/token/steps/authenticate-client.ts');
    expect(one).toContain('├─ extractClientCredentials()  core client-auth.ts');
    expect(one).not.toContain('validateSingleClientAuthMethod()');
    const two = renderStep(map, endpoint, step, 2);
    expect(two).toContain('│  ├─ validateSingleClientAuthMethod()  core client-auth.ts');
  });

  it('should draw the implementation of a member under it, with what it calls', () => {
    const kv = buildOpFlow({ features: DEFAULT_FEATURES, db: 'kv' });
    const kvMap = buildOpMap({ flow: kv, graph, frameworks: FRAMEWORKS });
    const text = renderStep(kvMap, endpointOf(kv, 'token'), stepOf(endpointOf(kv, 'token'), 'persist-access-token'), 2);
    expect(text).toMatch(/└─ AccessTokenStorage\.set {2}hono oidc-provider\/store\.ts:\d+ {2}\[member\]/);
    expect(text).toMatch(/\n {3}⇒ createProviderStores\(\) {2}hono oidc-provider\/db\/kv\/stores\.ts:\d+-\d+\n {6}├─ hashKey\(\)/);
  });

  it('should say where the step sits in the pipeline and what it reads and defines', () => {
    const text = renderStep(map, endpoint, step, 1);
    expect(text).toContain('pipeline: [parse-request] → [authenticate-client] → [require-sender-constraint]');
    expect(text).toContain('reads: params, authorization   defines: tokenClient, authenticatedClientId');
  });

  it('should draw the function of a step of the Next.js source for the Next.js flow', () => {
    const next = annotateFlowModules(buildOpFlow({ features: DEFAULT_FEATURES, framework: 'nextjs' }), 'nextjs');
    const nextMap = buildOpMap({ flow: next, graph, frameworks: FRAMEWORKS, framework: 'nextjs' });
    const text = renderStep(nextMap, endpointOf(next, 'token'), stepOf(endpointOf(next, 'token'), 'authenticate-client'), 1);
    expect(text).toContain('module: _oidc-provider/endpoints/token/steps/authenticate-client.ts');
    expect(text).toContain('authenticateTokenClient()  nextjs app/_oidc-provider/endpoints/token/steps/authenticate-client.ts');
    expect(text).toContain('├─ extractClientCredentials()  core client-auth.ts');
  });
});

describe('renderFunction', () => {
  const everything = [
    { flow: buildOpFlow({ features: EVERYTHING }) },
    { flow: annotateFlowModules(buildOpFlow({ features: EVERYTHING, framework: 'nextjs' }), 'nextjs'), framework: 'nextjs' },
  ];

  it('should show the card, its calls and the steps of every feature that use it', () => {
    const text = renderFunction(map, graph, functionOf(graph, 'validateClientAuthMethod'), { depth: 1, callers: false, everything });
    expect(text).toContain('validateClientAuthMethod()  core client-auth.ts');
    expect(text).toContain('⇐ called by step [authenticate-client] of POST /token  (every provider)');
    expect(text).toContain('⇐ called by step [authenticate-client] of POST /backchannel_authentication  (--enable ciba)');
    expect(text).toContain(
      '⇐ called by step [authenticate-client] of POST /token  (every provider)  [nextjs _oidc-provider/endpoints/token/steps/authenticate-client.ts]',
    );
    expect(text).toContain('├─ selectRegisteredClientAuthMethods()');
    expect(text).not.toContain('Called by');
  });

  it('should climb the callers up to the steps with --callers', () => {
    const text = renderFunction(map, graph, functionOf(graph, 'validateClientAuthMethodAllowed'), { depth: 2, callers: true, everything });
    expect(text).toContain('Called by');
    expect(text).toContain('← validateClientAuthMethod()  core client-auth.ts');
    expect(text).toContain('← authenticateTokenClient()  hono oidc-provider/endpoints/token/steps/authenticate-client.ts');
    expect(text).toContain('⇐ the function of step [authenticate-client] of POST /token  (every provider)');
    expect(text).toContain('(--enable device-authorization-grant)');
  });

  it('should draw the implementations of the generation asked for, and those of the feature a function is of', () => {
    const card = functionOf(graph, 'hono:authenticateWithPassword');
    const sql = buildOpFlow({ features: DEFAULT_FEATURES, db: 'sql' });
    const text = renderFunction(buildOpMap({ flow: sql, graph, frameworks: FRAMEWORKS }), graph, card, { depth: 1, callers: false, everything });
    expect(text.match(/⇒ createProviderStores\(\) {2}\S+ \S+\/db\/\w+/g)).toEqual(['⇒ createProviderStores()  hono oidc-provider/db/sql']);
    // The device grant is off in the map, and its function is shown as a provider with it runs it.
    expect(renderFunction(map, graph, functionOf(graph, 'createDeviceAuthorizationRecord'), { depth: 1, callers: false, everything }))
      .toMatch(/⇒ InMemoryDeviceAuthorizationStore {2}hono oidc-provider\/features\/device-authorization-grant\/store\.ts:\d+/);
  });

  it('should climb from an implementation to the callers of the member', () => {
    const text = renderFunction(map, graph, functionOf(graph, 'hono:buildGoogleSignIn'), { depth: 2, callers: true, everything });
    expect(text).toContain('⇐ called by step [describe-login-screen] of GET|POST /login  (every provider)  through LoginMethod.describe');
    expect(text).toMatch(/← LoginMethod\.describe {2}hono oidc-provider\/endpoints\/login\/login-method\.ts:\d+ {2}\[member\]\n +in createGoogleLoginMethod\(\)/);
    expect(text).toContain('⇐ the function of step [describe-login-screen] of GET|POST /login  (every provider)');
  });
});
