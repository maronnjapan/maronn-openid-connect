import { describe, it, expect } from 'vitest';
import { DEFAULT_FEATURES, type OidcFeatureConfig } from '../registry.js';
import { buildOpFlow, edgesForSteps } from '../flow/build.js';
import { resolveFlowSelection } from '../flow/flow-file.js';

const ALL_FEATURES: OidcFeatureConfig = {
  pkce: true,
  refreshToken: true,
  clientCredentials: true,
  introspection: true,
  revocation: true,
  requestObject: true,
  formPostResponseMode: true,
  implicitFlow: true,
  hybridFlow: true,
  oauthAuthorizationServerMetadata: true,
  par: true,
  tokenExchange: true,
  jarm: true,
  deviceAuthorizationGrant: true,
  idJag: true,
  wagDraft02: true,
  ciba: true,
  jwtIntrospectionResponse: true,
  rpInitiatedLogout: true,
  backchannelLogout: true,
  frontchannelLogout: true,
  sessionManagement: true,
  dynamicClientRegistration: true,
  googleLogin: true,
  dpop: true,
  mtls: true,
};

describe('buildOpFlow', () => {
  describe('endpoints', () => {
    it('should list the Basic OP endpoints in mount order by default', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      expect(flow.endpoints.map((e) => e.id)).toEqual([
        'discovery',
        'authorization-server-metadata',
        'jwks',
        'authorize',
        'login',
        'consent',
        'token',
        'userinfo',
        'introspection',
        'revocation',
      ]);
    });

    it('should add one box per experimental and extension endpoint when every feature is enabled', () => {
      const flow = buildOpFlow({ features: ALL_FEATURES });
      expect(flow.endpoints.map((e) => e.id)).toEqual([
        'discovery',
        'authorization-server-metadata',
        'jwks',
        'authorize',
        'login',
        'login-google',
        'consent',
        'token',
        'userinfo',
        'introspection',
        'revocation',
        'par',
        'register',
        'device-authorization',
        'device',
        'backchannel-authentication',
        'ciba',
        'logout',
        'check-session',
      ]);
    });

    it('should leave out the introspection and revocation endpoints when their features are disabled', () => {
      const flow = buildOpFlow({
        features: { ...DEFAULT_FEATURES, introspection: false, revocation: false },
      });
      expect(flow.endpoints.map((e) => e.id)).toEqual([
        'discovery',
        'authorization-server-metadata',
        'jwks',
        'authorize',
        'login',
        'consent',
        'token',
        'userinfo',
      ]);
    });

    it('should record the paths and methods of the Basic OP endpoints', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      expect(flow.endpoints.map((e) => [e.path, e.methods.join('|')])).toEqual([
        ['/.well-known/openid-configuration', 'GET'],
        ['/.well-known/oauth-authorization-server', 'GET'],
        ['/.well-known/jwks.json', 'GET'],
        ['/authorize', 'GET|POST'],
        ['/login', 'GET|POST'],
        ['/consent', 'GET|POST'],
        ['/token', 'POST'],
        ['/userinfo', 'GET|POST'],
        ['/introspect', 'POST'],
        ['/revoke', 'POST'],
      ]);
    });

    it('should copy the generation inputs into the document', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES, scopes: ['reports.read'], db: 'sql' });
      expect(flow.version).toBe(2);
      expect(flow.features).toEqual(DEFAULT_FEATURES);
      expect(flow.scopes).toEqual(['reports.read']);
      expect(flow.db).toBe('sql');
    });

    it('should record no database when --db was not given', () => {
      expect(buildOpFlow({ features: DEFAULT_FEATURES }).db).toBe(null);
    });
  });

  describe('journey edges', () => {
    it('should connect the Authorization Code Flow endpoints in the order a browser and client follow', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      expect(flow.edges).toEqual([
        { from: 'authorize', to: 'login', label: 'ログインが必要', kind: 'flow' },
        { from: 'authorize', to: 'consent', label: 'SSO: 同意が必要', kind: 'flow' },
        { from: 'authorize', to: 'token', label: 'code（prompt=none / SSO）', kind: 'flow' },
        { from: 'login', to: 'consent', label: '認証済み', kind: 'flow' },
        { from: 'consent', to: 'token', label: 'code', kind: 'flow' },
        { from: 'token', to: 'userinfo', label: 'access_token', kind: 'flow' },
        { from: 'token', to: 'introspection', label: 'token', kind: 'flow' },
        { from: 'token', to: 'revocation', label: 'token', kind: 'flow' },
      ]);
    });

    it('should only draw edges between endpoints that exist', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, par: true } });
      const parEdges = flow.edges.filter((e) => e.from === 'par');
      expect(parEdges).toEqual([{ from: 'par', to: 'authorize', label: 'request_uri', kind: 'flow' }]);
      const ids = new Set(flow.endpoints.map((e) => e.id));
      expect(flow.edges.filter((e) => !ids.has(e.from) || !ids.has(e.to))).toEqual([]);
    });
  });

  describe('token endpoint steps', () => {
    it('should list the standard pipeline by default', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      const token = flow.endpoints.find((e) => e.id === 'token');
      expect(token?.steps.map((s) => s.id)).toEqual([
        'parse-request',
        'authenticate-client',
        'require-sender-constraint',
        'dispatch-client-credentials',
        'validate-grant-type',
        'validate-refresh-token-grant',
        'validate-authorization-code-grant',
        'select-signing-keys',
        'resolve-subject',
        'decide-refresh-token-issuance',
        'resolve-acr-amr',
        'issue-access-token',
        'issue-id-token',
        'persist-access-token',
        'issue-refresh-token',
        'revoke-rotated-refresh-token',
        'build-token-response',
        'respond',
        'respond-error',
      ]);
    });

    it('should drop every refresh token step when refresh-token is disabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, refreshToken: false } });
      const token = flow.endpoints.find((e) => e.id === 'token');
      expect(token?.steps.map((s) => s.id)).toEqual([
        'parse-request',
        'authenticate-client',
        'require-sender-constraint',
        'dispatch-client-credentials',
        'validate-grant-type',
        'validate-authorization-code-grant',
        'select-signing-keys',
        'resolve-subject',
        'resolve-acr-amr',
        'issue-access-token',
        'issue-id-token',
        'persist-access-token',
        'build-token-response',
        'respond',
        'respond-error',
      ]);
    });

    it('should place the grant dispatches of the features between client authentication and grant_type validation', () => {
      const flow = buildOpFlow({ features: ALL_FEATURES });
      const token = flow.endpoints.find((e) => e.id === 'token');
      expect(token?.steps.slice(0, 18).map((s) => s.id)).toEqual([
        'parse-request',
        // WAG draft-02 §5: the grant needs no client authentication, so its dispatch comes before it.
        'dispatch-wag-draft-02',
        'require-dpop-nonce',
        'authenticate-mtls-client',
        'authenticate-client',
        // RFC 7523 §3.1: the grant of a request that presents client credentials is answered once they are validated.
        'dispatch-authenticated-wag-draft-02',
        'validate-certificate-grant-binding',
        'bind-client-certificate',
        'verify-dpop-proof',
        'validate-dpop-grant-binding',
        'require-sender-constraint',
        'dispatch-client-credentials',
        'dispatch-id-jag-issuance',
        'dispatch-id-jag-redemption',
        'dispatch-token-exchange',
        'dispatch-device-code',
        'dispatch-ciba',
        'validate-grant-type',
      ]);
    });

    // RFC 9449 §8: the nonce of the authorization server is required before
    // client authentication, so a request rejected for its nonce uses up no
    // client assertion. RFC 9449 §5: the DPoP proof decides the key every grant
    // binds its access token to, so it is checked before the first grant is
    // answered; a code or refresh token bound to a key (RFC 9449 §5 / §10) is
    // checked next, before a grant validation uses it up.
    it('should require the DPoP nonce before client authentication, and check the DPoP proof and the key of a bound grant right after it, when dpop is enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, dpop: true } });
      const token = flow.endpoints.find((e) => e.id === 'token');
      expect(token?.steps.slice(0, 7).map((s) => s.id)).toEqual([
        'parse-request',
        'require-dpop-nonce',
        'authenticate-client',
        'verify-dpop-proof',
        'validate-dpop-grant-binding',
        'require-sender-constraint',
        'dispatch-client-credentials',
      ]);
    });

    // RFC 8705 §3: the certificate of a client registered for certificate-bound tokens decides the
    // binding right after client authentication, before the DPoP proof and before the first grant.
    // RFC 8705 §4: a refresh token bound to a certificate is checked first, so a request that presents
    // it without its certificate is answered for the refresh token (invalid_grant), and before a grant
    // validation uses it up.
    // FAPI 2.0 Security Profile §5.3.2.1: the check that a binding was decided follows the blocks that decide it.
    // RFC 8705 §2: the certificate of the request is compared with the certificates of the client before
    // client authentication, which takes the result.
    it('should check the certificate of a bound refresh token and bind the client certificate right after client authentication, before the DPoP proof, when mtls and dpop are enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, dpop: true, mtls: true } });
      const token = flow.endpoints.find((e) => e.id === 'token');
      expect(token?.steps.slice(0, 10).map((s) => s.id)).toEqual([
        'parse-request',
        'require-dpop-nonce',
        'authenticate-mtls-client',
        'authenticate-client',
        'validate-certificate-grant-binding',
        'bind-client-certificate',
        'verify-dpop-proof',
        'validate-dpop-grant-binding',
        'require-sender-constraint',
        'dispatch-client-credentials',
      ]);
    });

    // RFC 8705 §2: every endpoint that authenticates clients compares the certificate right before client authentication.
    it.each([
      ['par', 'authenticate-mtls-pushing-client'],
      ['introspection', 'authenticate-mtls-introspection-client'],
      ['revocation', 'authenticate-mtls-revocation-client'],
      ['device-authorization', 'authenticate-mtls-device-client'],
      ['backchannel-authentication', 'authenticate-mtls-ciba-client'],
    ])('should authenticate the client by its certificate right before client authentication at the %s endpoint when mtls is enabled', (endpointId, stepId) => {
      const flow = buildOpFlow({ features: ALL_FEATURES });
      const steps = flow.endpoints.find((e) => e.id === endpointId)?.steps.map((s) => s.id) ?? [];
      expect(steps.slice(steps.indexOf(stepId), steps.indexOf(stepId) + 2)).toEqual([stepId, 'authenticate-client']);
    });

    it('should leave the certificate authentication out of every endpoint when mtls is not enabled', () => {
      const flow = buildOpFlow({ features: { ...ALL_FEATURES, mtls: false } });
      const steps = flow.endpoints.flatMap((e) => e.steps.map((s) => s.id));
      expect(steps.filter((id) => id.startsWith('authenticate-mtls-'))).toEqual([]);
    });

    it('should check the certificate of a bound access token after the token is resolved at the UserInfo endpoint when mtls is enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, mtls: true } });
      const userinfo = flow.endpoints.find((e) => e.id === 'userinfo');
      expect(userinfo?.steps.map((s) => s.id)).toEqual([
        'parse-access-token',
        'resolve-access-token',
        'verify-certificate-bound-access-token',
        'resolve-claims',
        'build-response',
        'respond',
        'respond-error',
      ]);
    });

    it('should branch from grant_type validation to the two grant validations', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      const token = flow.endpoints.find((e) => e.id === 'token');
      expect(token?.edges.filter((e) => e.from === 'validate-grant-type')).toEqual([
        {
          from: 'validate-grant-type',
          to: 'validate-authorization-code-grant',
          label: 'authorization_code',
          kind: 'branch',
        },
        { from: 'validate-grant-type', to: 'validate-refresh-token-grant', label: 'refresh_token', kind: 'branch' },
        { from: 'validate-grant-type', to: 'respond-error', kind: 'error' },
      ]);
    });
  });

  describe('userinfo endpoint steps', () => {
    it('should list the Bearer pipeline by default', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      const userinfo = flow.endpoints.find((e) => e.id === 'userinfo');
      expect(userinfo?.steps.map((s) => s.id)).toEqual([
        'parse-access-token',
        'resolve-access-token',
        'resolve-claims',
        'build-response',
        'respond',
        'respond-error',
      ]);
    });

    // RFC 9449 §7.1 / §7.2: the DPoP scheme is read before the Bearer one, and the key the token is
    // bound to is checked against how it was presented once the token is resolved.
    it('should read the DPoP scheme first and check the bound key after resolving the token when dpop is enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, dpop: true } });
      const userinfo = flow.endpoints.find((e) => e.id === 'userinfo');
      expect(userinfo?.steps.map((s) => s.id)).toEqual([
        'read-dpop-access-token',
        'parse-access-token',
        'resolve-access-token',
        'verify-dpop-access-token',
        'resolve-claims',
        'build-response',
        'respond',
        'respond-error',
      ]);
    });
  });

  describe('authorize endpoint steps', () => {
    it('should list the validation pipeline, the transaction and the three ways out', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      const authorize = flow.endpoints.find((e) => e.id === 'authorize');
      expect(authorize?.steps.map((s) => s.id)).toEqual([
        'parse-request',
        'resolve-client',
        'fetch-request-uri',
        'resolve-request-object',
        'resolve-redirect-uri',
        'resolve-form-post-response-mode',
        'resolve-fragment-response-mode',
        'validate-request',
        'validate-implicit-request',
        'validate-hybrid-request',
        'create-transaction',
        'validate-prompt-combination',
        'verify-id-token-hint',
        'authenticate-silently',
        'reuse-session',
        'issue-authorization-code',
        'continue-to-login',
        'respond-error',
      ]);
    });

    it('should add the PAR and JARM steps when those features are enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, par: true, jarm: true } });
      const authorize = flow.endpoints.find((e) => e.id === 'authorize');
      expect(authorize?.steps.map((s) => s.id).slice(0, 10)).toEqual([
        'parse-request',
        'resolve-pushed-request',
        'resolve-client',
        'fetch-request-uri',
        'resolve-request-object',
        'resolve-redirect-uri',
        'resolve-jarm-response-mode',
        'resolve-form-post-response-mode',
        'resolve-fragment-response-mode',
        'validate-request',
      ]);
    });

    // RFC 9449 §10: dpop_jkt is checked once the request is valid, and kept by the transaction.
    it('should check dpop_jkt after the request is validated and before the transaction is created when dpop is enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, dpop: true } });
      const authorize = flow.endpoints.find((e) => e.id === 'authorize');
      expect(authorize?.steps.map((s) => s.id).slice(7, 12)).toEqual([
        'validate-request',
        'validate-implicit-request',
        'validate-hybrid-request',
        'validate-dpop-jkt',
        'create-transaction',
      ]);
    });

    // RFC 9449 §8: the nonce of the authorization server is required before client authentication.
    // RFC 9449 §10.1: the key of the DPoP header of a pushed request becomes its dpop_jkt, checked once the
    // client is authenticated and before the pushed request is validated and stored.
    it('should require the DPoP nonce before client authentication and bind the pushed request to the DPoP key after it when par and dpop are enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, par: true, dpop: true } });
      const par = flow.endpoints.find((e) => e.id === 'par');
      expect(par?.steps.map((s) => s.id)).toEqual([
        'parse-request',
        'require-pushed-dpop-nonce',
        'authenticate-client',
        'bind-pushed-dpop-key',
        'validate-request',
        'store-request',
        'respond',
        'respond-error',
      ]);
    });

    // RFC 9449 §5.2: dpop_bound_access_tokens is checked once the other metadata is valid, and stored and
    // returned with the client.
    it('should register dpop_bound_access_tokens after the metadata is validated when dynamic-client-registration and dpop are enabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, dynamicClientRegistration: true, dpop: true } });
      const register = flow.endpoints.find((e) => e.id === 'register');
      expect(register?.steps.map((s) => s.id)).toEqual([
        'verify-initial-access-token',
        'check-request-headers',
        'parse-request',
        'verify-software-statement',
        'validate-metadata',
        'validate-dpop-client-metadata',
        'store-client',
        'respond',
        'respond-error',
      ]);
    });

    it('should register the client as validated when dynamic-client-registration is enabled without dpop', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, dynamicClientRegistration: true } });
      const register = flow.endpoints.find((e) => e.id === 'register');
      expect(register?.steps.map((s) => s.id)).toEqual([
        'verify-initial-access-token',
        'check-request-headers',
        'parse-request',
        'verify-software-statement',
        'validate-metadata',
        'store-client',
        'respond',
        'respond-error',
      ]);
    });

    it('should leave out the form_post step when form-post-response-mode is disabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, formPostResponseMode: false } });
      const authorize = flow.endpoints.find((e) => e.id === 'authorize');
      expect(authorize?.steps.map((s) => s.id).slice(0, 7)).toEqual([
        'parse-request',
        'resolve-client',
        'fetch-request-uri',
        'resolve-request-object',
        'resolve-redirect-uri',
        'resolve-fragment-response-mode',
        'validate-request',
      ]);
    });

    // OIDC Core 1.0 §6.1 / §6.2: the request and request_uri steps leave with
    // their feature, and the base rejects both parameters.
    it('should leave out the request_uri and Request Object steps when request-object is disabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, requestObject: false } });
      const authorize = flow.endpoints.find((e) => e.id === 'authorize');
      expect(authorize?.steps.map((s) => s.id).slice(0, 4)).toEqual([
        'parse-request',
        'resolve-client',
        'resolve-redirect-uri',
        'resolve-form-post-response-mode',
      ]);
    });

    // OIDC Core 1.0 §3.2 / §3.3: without the two features, the authorization
    // endpoint answers response_type=code only, and /consent always issues a
    // code (hybrid-flow requires implicit-flow, so both go together).
    it('should leave out the Implicit Flow and Hybrid Flow steps of /authorize and /consent when both are disabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, implicitFlow: false, hybridFlow: false } });
      const stepsOf = (id: string) => flow.endpoints.find((e) => e.id === id)?.steps.map((s) => s.id);
      expect(stepsOf('authorize')?.slice(0, 8)).toEqual([
        'parse-request',
        'resolve-client',
        'fetch-request-uri',
        'resolve-request-object',
        'resolve-redirect-uri',
        'resolve-form-post-response-mode',
        'validate-request',
        'create-transaction',
      ]);
      expect(stepsOf('consent')).toEqual([
        'load-transaction',
        'describe-consent-screen',
        'reject-cross-origin-post',
        'validate-csrf-token',
        'deny-authorization',
        'validate-decision',
        'require-authenticated-subject',
        'issue-authorization-code',
        'record-consent',
        'build-authorization-response',
      ]);
    });

    // OIDC Core 1.0 §3.3: the Hybrid Flow steps leave with their feature; the
    // Implicit Flow keeps its own (the fragment response mode among them).
    it('should leave out the Hybrid Flow steps of /authorize and /consent when hybrid-flow is disabled', () => {
      const flow = buildOpFlow({ features: { ...DEFAULT_FEATURES, hybridFlow: false } });
      const stepsOf = (id: string) => flow.endpoints.find((e) => e.id === id)?.steps.map((s) => s.id);
      expect(stepsOf('authorize')?.slice(0, 10)).toEqual([
        'parse-request',
        'resolve-client',
        'fetch-request-uri',
        'resolve-request-object',
        'resolve-redirect-uri',
        'resolve-form-post-response-mode',
        'resolve-fragment-response-mode',
        'validate-request',
        'validate-implicit-request',
        'create-transaction',
      ]);
      expect(stepsOf('consent')?.slice(6, 9)).toEqual([
        'require-authenticated-subject',
        'issue-implicit-response',
        'issue-authorization-code',
      ]);
    });

    // The default: both flows, the Hybrid Flow after the Implicit Flow it requires.
    it('should list the Implicit Flow and Hybrid Flow steps of /consent by default', () => {
      const flow = buildOpFlow({ features: DEFAULT_FEATURES });
      const consent = flow.endpoints.find((e) => e.id === 'consent');
      expect(consent?.steps.map((s) => s.id).slice(6, 10)).toEqual([
        'require-authenticated-subject',
        'issue-implicit-response',
        'issue-hybrid-response',
        'issue-authorization-code',
      ]);
    });

    // scopes.ts is generated in every configuration, so the scope policy is
    // called whether or not custom scopes were declared.
    it('should list the scope policy call with and without custom scopes', () => {
      const without = buildOpFlow({ features: DEFAULT_FEATURES });
      const withScopes = buildOpFlow({ features: DEFAULT_FEATURES, scopes: ['reports.read'] });
      const calls = (flow: typeof without) =>
        flow.endpoints.find((e) => e.id === 'authorize')?.steps.find((s) => s.id === 'validate-request')?.calls;
      expect(calls(without)?.includes('hono:oidc-provider/scopes.ts#findUnsupportedScopes')).toBe(true);
      expect(calls(withScopes)?.includes('hono:oidc-provider/scopes.ts#findUnsupportedScopes')).toBe(true);
    });
  });

  describe('structure', () => {
    const flows = [
      buildOpFlow({ features: DEFAULT_FEATURES }),
      buildOpFlow({ features: ALL_FEATURES, scopes: ['reports.read'], db: 'kv' }),
      buildOpFlow({ features: { ...DEFAULT_FEATURES, refreshToken: false, requestObject: false } }),
      buildOpFlow({ features: { ...DEFAULT_FEATURES, dpop: true } }),
    ];

    it('should give every step of an endpoint a unique id and a unique function name', () => {
      for (const flow of flows) {
        for (const endpoint of flow.endpoints) {
          const ids = endpoint.steps.map((s) => s.id);
          const functions = endpoint.steps.map((s) => s.function);
          expect(new Set(ids).size).toBe(ids.length);
          expect(new Set(functions).size).toBe(functions.length);
        }
      }
    });

    it('should only draw step edges between steps of the same endpoint', () => {
      for (const flow of flows) {
        for (const endpoint of flow.endpoints) {
          const ids = new Set(endpoint.steps.map((s) => s.id));
          expect(endpoint.edges.filter((e) => !ids.has(e.from) || !ids.has(e.to))).toEqual([]);
        }
      }
    });

    // An after / before entry may name a step of a feature that is off (the
    // check ignores it), as verify-dpop-proof names the ID-JAG issuance with
    // dpop on and id-jag off; it never names a step the endpoint cannot have.
    it('should name steps of the endpoint with every feature on in after and before, and existing steps in calledFrom', () => {
      const all = buildOpFlow({ features: ALL_FEATURES });
      for (const flow of flows) {
        for (const endpoint of flow.endpoints) {
          const ids = new Set(endpoint.steps.map((s) => s.id));
          const possible = new Set(all.endpoints.find((e) => e.id === endpoint.id)?.steps.map((s) => s.id));
          for (const step of endpoint.steps) {
            const bounds = [...(step.after ?? []), ...(step.before ?? [])];
            expect(bounds.filter((id) => !possible.has(id))).toEqual([]);
            expect((step.calledFrom ?? []).filter((id) => !ids.has(id))).toEqual([]);
          }
        }
      }
    });

    it('should describe a default step order that --flow accepts unchanged', () => {
      for (const flow of flows) {
        const selection = resolveFlowSelection(flow);
        expect(selection.steps).toEqual({});
        expect(selection.endpointOrder).toEqual(flow.endpoints.map((e) => e.id));
      }
    });
  });
});

describe('edgesForSteps', () => {
  it('should draw the arrows of an endpoint as the generation with just those steps does', () => {
    const features = Object.fromEntries(Object.keys(DEFAULT_FEATURES).map((key) => [key, true])) as OidcFeatureConfig;
    const all = buildOpFlow({ features: { ...features, idJag: false, tokenExchange: false, deviceAuthorizationGrant: false, ciba: false } });
    const token = all.endpoints.find((endpoint) => endpoint.id === 'token');
    expect(edgesForSteps('token', token?.steps.map((step) => step.id) ?? [])).toEqual(token?.edges);
  });
});
