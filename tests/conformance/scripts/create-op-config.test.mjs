import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASIC_OP_TEST_PLAN,
  CONFIG_OP_TEST_PLAN,
  DYNAMIC_OP_TEST_PLAN,
  FAPI2_CLIENT_PRIVATE_JWKS,
  FAPI2_CLIENT_PUBLIC_JWKS,
  FAPI2_OP_MANUAL_REVIEW_MODULES,
  FAPI2_OP_TEST_PLAN,
  FORMPOST_BASIC_OP_TEST_PLAN,
  FORMPOST_HYBRID_OP_TEST_PLAN,
  FORMPOST_IMPLICIT_OP_TEST_PLAN,
  HYBRID_OP_TEST_PLAN,
  IMPLICIT_OP_TEST_PLAN,
  BACKCHANNEL_LOGOUT_OP_TEST_PLAN,
  FRONTCHANNEL_LOGOUT_OP_TEST_PLAN,
  LOGOUT_RESPONSE_TYPES,
  RP_INITIATED_LOGOUT_OP_TEST_PLAN,
  SESSION_MANAGEMENT_OP_TEST_PLAN,
  opTestPlan,
  REQUEST_OBJECT_PUBLIC_JWK,
  REQUEST_OBJECT_PRIVATE_JWK,
  REQUEST_OBJECT_SIGNING_ALG,
  createOpConformanceArtifacts,
  resolveSampleApp,
  writeOpConformanceArtifacts,
} from './create-op-config.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));

describe('createOpConformanceArtifacts', () => {
  describe('OIDF Basic OP static client configuration', () => {
    it('should generate static clients matching the OIDF callback URI', () => {
      const artifacts = createOpConformanceArtifacts({
        alias: 'maronn-basic-op',
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'hono-cloudflare',
      });

      assert.equal(BASIC_OP_TEST_PLAN, 'oidcc-basic-certification-test-plan[server_metadata=discovery][client_registration=static_client]');
      assert.deepEqual(artifacts.config, {
        alias: 'maronn-basic-op',
        description: 'maronn-openid-connect Basic OP certification check for the Hono Cloudflare sample',
        server: {
          discoveryUrl: 'https://op-tls:3443/.well-known/openid-configuration',
        },
        client: {
          client_id: 'oidf-basic-client',
          client_secret: 'oidf-basic-client-secret',
          scope: 'openid',
          // OIDC Core 1.0 §6.1 / RFC 9101: the suite holds the private key and
          // signs Request Objects with RS256 so the OP can verify them.
          jwks: { keys: [REQUEST_OBJECT_PRIVATE_JWK] },
          request_object_signing_alg: 'RS256',
        },
        client2: {
          client_id: 'oidf-basic-client-2',
          client_secret: 'oidf-basic-client-2-secret',
          scope: 'openid',
          jwks: { keys: [REQUEST_OBJECT_PRIVATE_JWK] },
          request_object_signing_alg: 'RS256',
        },
        client_secret_post: {
          client_id: 'oidf-post-client',
          client_secret: 'oidf-post-client-secret',
          scope: 'openid',
          jwks: { keys: [REQUEST_OBJECT_PRIVATE_JWK] },
          request_object_signing_alg: 'RS256',
        },
        browser: [
          {
            match: 'https://op-tls:3443/authorize*',
            tasks: [
              {
                task: 'Login',
                optional: true,
                match: 'https://op-tls:3443/login*',
                commands: [
                  ['text', 'name', 'username', 'testuser', 'optional'],
                  ['text', 'name', 'password', 'password', 'optional'],
                  ['click', 'css', 'button[type="submit"]'],
                ],
              },
              {
                task: 'Consent',
                optional: true,
                match: 'https://op-tls:3443/consent*',
                commands: [
                  ['click', 'css', 'button[name="action"][value="approve"]'],
                ],
              },
              {
                // Optional so manual-review / error-page modules
                // (ensure-registered-redirect-uri, prompt-login, max-age-1) are
                // not reported INTERRUPTED when the browser never reaches a suite
                // callback. See create-op-config.mjs for the rationale.
                task: 'Verify Complete',
                optional: true,
                match: 'https://conformance-nginx:8443/test/*/callback*',
                commands: [
                  ['wait', 'id', 'submission_complete', 10],
                ],
              },
            ],
          },
        ],
      });
      assert.deepEqual(artifacts.clients, [
        {
          clientId: 'oidf-basic-client',
          clientSecret: 'oidf-basic-client-secret',
          redirectUris: [
            'https://conformance-nginx:8443/test/a/maronn-basic-op/callback',
            'https://conformance-nginx:8443/test/a/maronn-basic-op/callback?dummy1=lorem&dummy2=ipsum',
          ],
          clientType: 'confidential',
          grantTypes: ['authorization_code', 'refresh_token'],
          tokenEndpointAuthMethods: ['client_secret_basic'],
          responseTypes: ['code'],
          // OIDC Core 1.0 §6.1 / RFC 9101: the OP trusts the public half so it can
          // verify Request Objects the suite signs with the private half.
          keys: { request_object: { keys: [REQUEST_OBJECT_PUBLIC_JWK] } },
        },
        {
          clientId: 'oidf-basic-client-2',
          clientSecret: 'oidf-basic-client-2-secret',
          redirectUris: [
            'https://conformance-nginx:8443/test/a/maronn-basic-op/callback',
            'https://conformance-nginx:8443/test/a/maronn-basic-op/callback?dummy1=lorem&dummy2=ipsum',
          ],
          clientType: 'confidential',
          grantTypes: ['authorization_code', 'refresh_token'],
          tokenEndpointAuthMethods: ['client_secret_basic'],
          responseTypes: ['code'],
          keys: { request_object: { keys: [REQUEST_OBJECT_PUBLIC_JWK] } },
        },
        {
          clientId: 'oidf-post-client',
          clientSecret: 'oidf-post-client-secret',
          redirectUris: [
            'https://conformance-nginx:8443/test/a/maronn-basic-op/callback',
            'https://conformance-nginx:8443/test/a/maronn-basic-op/callback?dummy1=lorem&dummy2=ipsum',
          ],
          clientType: 'confidential',
          grantTypes: ['authorization_code', 'refresh_token'],
          tokenEndpointAuthMethods: ['client_secret_post'],
          responseTypes: ['code'],
          keys: { request_object: { keys: [REQUEST_OBJECT_PUBLIC_JWK] } },
        },
      ]);
    });

    it('should register a client JWKS for signed Request Object verification when provided', () => {
      // OIDC Core 1.0 §6.1: the suite signs Request Objects with its own key, so the
      // OP must trust that public JWKS via static client registration.
      const clientJwks = {
        keys: [
          {
            kty: 'RSA',
            use: 'sig',
            alg: 'RS256',
            kid: 'oidf-suite-key',
            n: 'sXch-modulus',
            e: 'AQAB',
          },
        ],
      };

      const artifacts = createOpConformanceArtifacts({
        alias: 'maronn-basic-op',
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'hono-cloudflare',
        clientJwks,
      });

      assert.deepEqual(artifacts.clients[0].keys, { request_object: clientJwks });
      assert.deepEqual(artifacts.clients[1].keys, { request_object: clientJwks });
      assert.deepEqual(artifacts.clients[2].keys, { request_object: clientJwks });
    });

    it('should wire the default conformance Request Object key on both the OP and the suite', () => {
      // OIDC Core 1.0 §6.1 / RFC 9101: with no override, the OP trusts the public
      // half and the suite signs with the private half of the same keypair, so the
      // Basic OP Request Object modules run as a real automated test target.
      const artifacts = createOpConformanceArtifacts({
        alias: 'maronn-basic-op',
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'hono-cloudflare',
      });

      // OP side trusts only the public half (no private material must leak here).
      for (const client of artifacts.clients) {
        assert.deepEqual(client.keys, { request_object: { keys: [REQUEST_OBJECT_PUBLIC_JWK] } });
      }
      assert.equal('d' in REQUEST_OBJECT_PUBLIC_JWK, false);

      // Suite side holds the private half and is told to sign with RS256.
      for (const suiteClient of [
        artifacts.config.client,
        artifacts.config.client2,
        artifacts.config.client_secret_post,
      ]) {
        assert.deepEqual(suiteClient.jwks, { keys: [REQUEST_OBJECT_PRIVATE_JWK] });
        assert.equal(suiteClient.request_object_signing_alg, 'RS256');
      }
      assert.equal(REQUEST_OBJECT_PRIVATE_JWK.d.length > 0, true);

      // Both halves are the same keypair: identical kid and modulus.
      assert.equal(REQUEST_OBJECT_PUBLIC_JWK.kid, REQUEST_OBJECT_PRIVATE_JWK.kid);
      assert.equal(REQUEST_OBJECT_PUBLIC_JWK.n, REQUEST_OBJECT_PRIVATE_JWK.n);
      assert.equal(REQUEST_OBJECT_SIGNING_ALG, 'RS256');
    });

    // The authorization request carries the callback in its redirect_uri
    // query parameter, so a pattern that is not anchored to the suite also
    // matches the URL of the OP: on the error page of
    // oidcc-ensure-registered-redirect-uri the browser would wait for a
    // submission that never comes, and the module would be INTERRUPTED instead
    // of waiting for its screenshot.
    it('should look for the end of the flow on the callback of the suite only', () => {
      const artifacts = createOpConformanceArtifacts({
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443/',
      });

      const [automation] = artifacts.config.browser;
      assert.deepEqual(
        automation.tasks.map(({ task, match }) => [task, match]),
        [
          ['Login', 'https://op-tls:3443/login*'],
          ['Consent', 'https://op-tls:3443/consent*'],
          ['Verify Complete', 'https://conformance-nginx:8443/test/*/callback*'],
        ],
      );
    });

    it('should normalize base URLs before deriving discovery and callbacks', () => {
      const artifacts = createOpConformanceArtifacts({
        alias: 'alias-with-trailing-slashes',
        opIssuer: 'https://op-tls:3443/',
        suiteBaseUrl: 'https://conformance-nginx:8443/',
        sampleApp: 'express-flyio',
      });

      assert.equal(artifacts.config.server.discoveryUrl, 'https://op-tls:3443/.well-known/openid-configuration');
      assert.deepEqual(artifacts.clients[0].redirectUris, [
        'https://conformance-nginx:8443/test/a/alias-with-trailing-slashes/callback',
        'https://conformance-nginx:8443/test/a/alias-with-trailing-slashes/callback?dummy1=lorem&dummy2=ipsum',
      ]);
      assert.equal(artifacts.config.description, 'maronn-openid-connect Basic OP certification check for the Express sample');
    });
  });

  describe('OIDF Implicit OP static client configuration', () => {
    it('should register a public client for both response types of the Implicit Flow', () => {
      // OIDC Core 1.0 §3.2: the plan runs its modules with response_type=id_token
      // and with id_token token, so the client registers both, and the implicit
      // grant type that pairs with them (OIDC Dynamic Client Registration 1.0 §2).
      // It never calls the token endpoint: a browser-based (public) client.
      const artifacts = createOpConformanceArtifacts({
        plan: 'implicit',
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'hono-cloudflare',
      });

      assert.deepEqual(artifacts.clients, [
        {
          clientId: 'oidf-implicit-client',
          redirectUris: [
            'https://conformance-nginx:8443/test/a/maronn-implicit-op/callback',
            'https://conformance-nginx:8443/test/a/maronn-implicit-op/callback?dummy1=lorem&dummy2=ipsum',
          ],
          clientType: 'public',
          grantTypes: ['implicit'],
          tokenEndpointAuthMethods: ['none'],
          responseTypes: ['id_token', 'id_token token'],
          keys: { request_object: { keys: [REQUEST_OBJECT_PUBLIC_JWK] } },
        },
      ]);
    });

    it('should configure the one suite client of the plan without a client secret', () => {
      // The Implicit OP plan only uses `client` (no module of it has a second
      // client or client_secret_post), and the public client has no secret.
      const options = {
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'hono-cloudflare',
      };
      const artifacts = createOpConformanceArtifacts({ ...options, plan: 'implicit' });
      const basicArtifacts = createOpConformanceArtifacts({ ...options, plan: 'basic' });

      assert.deepEqual(artifacts.config, {
        alias: 'maronn-implicit-op',
        description: 'maronn-openid-connect Implicit OP certification check for the Hono Cloudflare sample',
        server: {
          discoveryUrl: 'https://op-tls:3443/.well-known/openid-configuration',
        },
        client: {
          client_id: 'oidf-implicit-client',
          scope: 'openid',
          // OIDC Core 1.0 §6.1 / RFC 9101: the Request Object modules of the plan
          // sign with the same key as those of the Basic OP plan.
          jwks: { keys: [REQUEST_OBJECT_PRIVATE_JWK] },
          request_object_signing_alg: 'RS256',
        },
        // The same login and consent screens answer both plans.
        browser: basicArtifacts.config.browser,
      });
    });

    it('should reject a plan the conformance runs do not configure', () => {
      assert.throws(
        () => createOpConformanceArtifacts({ plan: 'fapi' }),
        {
          message:
            'Unsupported CONFORMANCE_PLAN "fapi". Expected one of: basic, implicit, hybrid, dynamic, config, ' +
            'formpost-basic, formpost-implicit, formpost-hybrid, fapi2, rp-initiated-logout, session-management, ' +
            'frontchannel-logout, backchannel-logout',
        },
      );
    });
  });

  describe('OIDF Hybrid OP static client configuration', () => {
    it('should register the three confidential clients of the plan for the response types of the Hybrid Flow', () => {
      // OIDC Core 1.0 §3.3: the plan runs its modules with response_type=code
      // id_token, code token and code id_token token, so every client registers
      // the three, with the authorization_code and implicit grant types that
      // pair with them (OIDC Dynamic Client Registration 1.0 §2). The clients
      // exchange the code at the token endpoint, so they have secrets.
      const artifacts = createOpConformanceArtifacts({
        plan: 'hybrid',
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'hono-cloudflare',
      });

      const hybridClient = (clientId, clientSecret, tokenEndpointAuthMethod) => ({
        clientId,
        clientSecret,
        redirectUris: [
          'https://conformance-nginx:8443/test/a/maronn-hybrid-op/callback',
          'https://conformance-nginx:8443/test/a/maronn-hybrid-op/callback?dummy1=lorem&dummy2=ipsum',
        ],
        clientType: 'confidential',
        grantTypes: ['authorization_code', 'implicit', 'refresh_token'],
        tokenEndpointAuthMethods: [tokenEndpointAuthMethod],
        responseTypes: ['code id_token', 'code token', 'code id_token token'],
        keys: { request_object: { keys: [REQUEST_OBJECT_PUBLIC_JWK] } },
      });
      assert.deepEqual(artifacts.clients, [
        hybridClient('oidf-hybrid-client', 'oidf-hybrid-client-secret', 'client_secret_basic'),
        hybridClient('oidf-hybrid-client-2', 'oidf-hybrid-client-2-secret', 'client_secret_basic'),
        hybridClient('oidf-hybrid-post-client', 'oidf-hybrid-post-client-secret', 'client_secret_post'),
      ]);
    });

    it('should configure the suite clients of the plan like those of the Basic OP plan', () => {
      // The Hybrid OP plan runs oidcc-refresh-token (client2) and
      // oidcc-server-client-secret-post (client_secret_post) for each response type.
      const options = {
        opIssuer: 'https://op-tls:3443',
        suiteBaseUrl: 'https://conformance-nginx:8443',
        sampleApp: 'nextjs-vercel',
      };
      const artifacts = createOpConformanceArtifacts({ ...options, plan: 'hybrid' });
      const basicArtifacts = createOpConformanceArtifacts({ ...options, plan: 'basic' });

      const suiteClient = (clientId, clientSecret) => ({
        client_id: clientId,
        client_secret: clientSecret,
        scope: 'openid',
        jwks: { keys: [REQUEST_OBJECT_PRIVATE_JWK] },
        request_object_signing_alg: 'RS256',
      });
      assert.deepEqual(artifacts.config, {
        alias: 'maronn-hybrid-op',
        description: 'maronn-openid-connect Hybrid OP certification check for the Next.js sample',
        server: {
          discoveryUrl: 'https://op-tls:3443/.well-known/openid-configuration',
        },
        client: suiteClient('oidf-hybrid-client', 'oidf-hybrid-client-secret'),
        client2: suiteClient('oidf-hybrid-client-2', 'oidf-hybrid-client-2-secret'),
        client_secret_post: suiteClient('oidf-hybrid-post-client', 'oidf-hybrid-post-client-secret'),
        // The same login and consent screens answer every plan.
        browser: basicArtifacts.config.browser,
      });
    });
  });

  describe('OIDF Form Post OP static client configuration', () => {
    // The suite runs the modules of the Basic OP, Implicit OP and Hybrid OP
    // plans with response_mode=form_post and changes no other variant
    // (AbstractFormPostTestPlan), so each Form Post OP plan needs the static
    // clients of the plan whose modules it runs, registered for its own alias.
    const options = {
      opIssuer: 'https://op-tls:3443',
      suiteBaseUrl: 'https://conformance-nginx:8443',
      sampleApp: 'hono-cloudflare',
    };

    for (const [plan, basePlan, displayName] of [
      ['formpost-basic', 'basic', 'Form Post Basic OP'],
      ['formpost-implicit', 'implicit', 'Form Post Implicit OP'],
      ['formpost-hybrid', 'hybrid', 'Form Post Hybrid OP'],
    ]) {
      it(`should register the static clients of the ${basePlan} plan for the callback of the ${plan} plan`, () => {
        const artifacts = createOpConformanceArtifacts({ ...options, plan });
        const baseArtifacts = createOpConformanceArtifacts({ ...options, plan: basePlan });
        const callbackUri = `https://conformance-nginx:8443/test/a/maronn-${plan}-op/callback`;

        assert.deepEqual(
          artifacts.clients,
          baseArtifacts.clients.map((client) => ({
            ...client,
            redirectUris: [callbackUri, `${callbackUri}?dummy1=lorem&dummy2=ipsum`],
          })),
        );
      });

      it(`should configure the suite clients of the ${basePlan} plan under the alias of the ${plan} plan`, () => {
        const artifacts = createOpConformanceArtifacts({ ...options, plan });
        const baseArtifacts = createOpConformanceArtifacts({ ...options, plan: basePlan });

        assert.deepEqual(artifacts.config, {
          ...baseArtifacts.config,
          alias: `maronn-${plan}-op`,
          description: `maronn-openid-connect ${displayName} certification check for the Hono Cloudflare sample`,
        });
      });

      it(`should expect no skipped module in the ${plan} plan`, () => {
        assert.deepEqual(createOpConformanceArtifacts({ ...options, plan }).expectedSkips, []);
      });
    }
  });
});

describe('writeOpConformanceArtifacts', () => {
  describe('generated files', () => {
    it('should write the suite configuration of the plan under the name of the plan', async () => {
      const outDir = await mkdtemp(join(tmpdir(), 'maronn-conformance-'));
      try {
        const written = await writeOpConformanceArtifacts({ plan: 'implicit', outDir });

        assert.equal(written.paths.configPath, join(outDir, 'implicit-op-config.json'));
        assert.deepEqual(JSON.parse(await readFile(written.paths.configPath, 'utf8')), written.config);
        assert.deepEqual(JSON.parse(await readFile(join(outDir, 'oidc-clients.json'), 'utf8')), written.clients);
        assert.equal(await readFile(join(outDir, 'test-plan.txt'), 'utf8'), `${IMPLICIT_OP_TEST_PLAN}\n`);
        assert.deepEqual(JSON.parse(await readFile(join(outDir, 'expected-skips.json'), 'utf8')), []);
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });

    it('should write the skips the run expects for run-test-plan.py', async () => {
      const outDir = await mkdtemp(join(tmpdir(), 'maronn-conformance-'));
      try {
        const written = await writeOpConformanceArtifacts({ plan: 'dynamic', outDir });

        assert.equal(written.paths.expectedSkipsPath, join(outDir, 'expected-skips.json'));
        assert.deepEqual(JSON.parse(await readFile(written.paths.expectedSkipsPath, 'utf8')), written.expectedSkips);
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });

    it('should write the warnings the run expects for run-test-plan.py', async () => {
      const outDir = await mkdtemp(join(tmpdir(), 'maronn-conformance-'));
      try {
        const written = await writeOpConformanceArtifacts({ plan: 'fapi2', outDir });

        assert.equal(written.paths.expectedFailuresPath, join(outDir, 'expected-failures.json'));
        assert.deepEqual(JSON.parse(await readFile(written.paths.expectedFailuresPath, 'utf8')), written.expectedFailures);
        assert.equal(written.expectedFailures.length, 1);
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });

    it('should write an empty list of expected warnings for a plan that expects none', async () => {
      const outDir = await mkdtemp(join(tmpdir(), 'maronn-conformance-'));
      try {
        await writeOpConformanceArtifacts({ plan: 'basic', outDir });

        assert.deepEqual(JSON.parse(await readFile(join(outDir, 'expected-failures.json'), 'utf8')), []);
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });
  });
});

describe('run-suite-runner.sh', () => {
  it('should hand the expected skips of the run to run-test-plan.py', () => {
    const runnerScript = readFileSync(join(scriptDir, 'run-suite-runner.sh'), 'utf8');

    assert.match(runnerScript, /--expected-skips-file "\$\{EXPECTED_SKIPS_PATH\}"/);
  });

  it('should hand the expected warnings of the run to run-test-plan.py', () => {
    const runnerScript = readFileSync(join(scriptDir, 'run-suite-runner.sh'), 'utf8');

    assert.match(runnerScript, /EXPECTED_FAILURES_PATH="\$\{CONFORMANCE_EXPECTED_FAILURES_PATH:-\/workspace\/tests\/conformance\/\.generated\/expected-failures\.json\}"/);
    assert.match(runnerScript, /--expected-failures-file "\$\{EXPECTED_FAILURES_PATH\}"/);
  });
});

describe('run-op.sh', () => {
  describe('sample OP startup environment', () => {
    // The Basic OP and Hybrid OP plans, and the Form Post OP plans that run
    // their modules, have modules that exchange an authorization code without
    // PKCE (README); the Implicit OP plans issue no authorization code.
    it('should enable non-PKCE authorization code flow for the plans that exchange a code without PKCE only', () => {
      const runScript = readFileSync(join(scriptDir, 'run-op.sh'), 'utf8');
      const compose = readFileSync(join(scriptDir, '../docker-compose.yml'), 'utf8');

      assert.match(runScript, /\n  basic\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1\n/);
      assert.match(runScript, /\n  implicit\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0\n/);
      assert.match(runScript, /\n  hybrid\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1\n/);
      assert.match(runScript, /\n  dynamic\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1\n/);
      assert.match(runScript, /\n  config\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0\n/);
      assert.match(runScript, /\n  formpost-basic\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1\n/);
      assert.match(runScript, /\n  formpost-implicit\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0\n/);
      assert.match(runScript, /\n  formpost-hybrid\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1\n/);
      assert.match(runScript, /\n  fapi2\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=0\n/);
      assert.match(
        runScript,
        /export OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW="\$\{OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW:-\$\{DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW\}\}"/,
      );
      assert.match(
        compose,
        /OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW: \${OIDC_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW:-0}/,
      );
    });
  });

  describe('FAPI 2.0 Security Profile', () => {
    // FAPI 2.0 Security Profile §5.3.2.1 / §5.3.2.2: only the fapi2 plan runs
    // the sample as an authorization server of the profile, and it sends no
    // unsigned Request Object.
    it('should run the sample with the settings of the profile for the fapi2 plan only', () => {
      const runScript = readFileSync(join(scriptDir, 'run-op.sh'), 'utf8');
      const compose = readFileSync(join(scriptDir, '../docker-compose.yml'), 'utf8');

      assert.match(runScript, /\nDEFAULT_FAPI2_SECURITY_PROFILE=0\n/);
      assert.match(runScript, /\n  fapi2\)\n(?:    .*\n)*?    DEFAULT_FAPI2_SECURITY_PROFILE=1\n/);
      assert.equal(runScript.match(/DEFAULT_FAPI2_SECURITY_PROFILE=1/g)?.length, 1);
      assert.match(runScript, /\n  fapi2\)\n(?:    .*\n)*?    DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT=0\n/);
      assert.equal(runScript.match(/DEFAULT_ALLOW_UNSIGNED_REQUEST_OBJECT=0/g)?.length, 1);
      assert.match(
        runScript,
        /export OIDC_FAPI2_SECURITY_PROFILE="\$\{OIDC_FAPI2_SECURITY_PROFILE:-\$\{DEFAULT_FAPI2_SECURITY_PROFILE\}\}"/,
      );
      assert.match(compose, /OIDC_FAPI2_SECURITY_PROFILE: \${OIDC_FAPI2_SECURITY_PROFILE:-0}/);
    });

    // FAPI 2.0 Security Profile §5.2.2: the plan fails a TLS 1.2 endpoint that
    // accepts a cipher suite BCP 195 does not recommend.
    it('should offer only the cipher suites of BCP 195 for TLS 1.2 on the proxy of the OP', () => {
      const proxy = readFileSync(join(scriptDir, '../nginx/op-tls.conf'), 'utf8');

      assert.match(
        proxy,
        /ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;/,
      );
    });
  });

  describe('failed runs', () => {
    // The job log shows only the runner service: an OP that does not come up
    // says why only in its own log.
    it('should print the end of the log of the op service when the run fails', () => {
      const runScript = readFileSync(join(scriptDir, 'run-op.sh'), 'utf8');

      assert.match(
        runScript,
        /if \[\[ "\$\{status\}" -ne 0 \]\]; then\n(?:  #.*\n)*  echo "[^"\n]*" >&2\n  docker compose -f "\$\{COMPOSE_FILE\}" logs --no-color --tail 80 op >&2 \|\| true\nfi\n/,
      );
    });
  });
});

describe('docker-compose.yml', () => {
  describe('op service', () => {
    // The OP runs on the workspace mounted read-only: wrangler dev
    // (hono-cloudflare) keeps D1 under OIDC_D1_PERSIST_PATH, and the node:sqlite
    // samples (express-flyio, fastify-flyio, nextjs-vercel) keep their database
    // in OIDC_SQLITE_PATH, .data/oidc.sqlite of the workspace by default.
    it('should keep the data of every sample OP outside the read-only workspace', () => {
      const compose = readFileSync(join(scriptDir, '../docker-compose.yml'), 'utf8');

      assert.match(compose, /\n      - \.\.\/\.\.:\/workspace:ro\n/);
      assert.match(compose, /\n      OIDC_D1_PERSIST_PATH: \/tmp\/maronn-openid-connect-d1\n/);
      assert.match(compose, /\n      OIDC_SQLITE_PATH: \/tmp\/maronn-openid-connect\.sqlite\n/);
    });

    // The OP fetches the jwks_uri, request_uri and sector_identifier_uri the
    // suite serves (Dynamic OP plan) over verified TLS: it trusts the CA of the
    // run, which issued the certificate of conformance-nginx.
    it('should trust the CA of the run and give the suite proxy a certificate of that CA', () => {
      const compose = readFileSync(join(scriptDir, '../docker-compose.yml'), 'utf8');

      assert.match(compose, /\n      NODE_EXTRA_CA_CERTS: \/workspace\/tests\/conformance\/\.generated\/certs\/ca\.crt\n/);
      assert.match(compose, /\n      - \.\/\.generated\/certs\/conformance-nginx\.crt:\/etc\/ssl\/certs\/nginx-selfsigned\.crt:ro\n/);
      assert.match(compose, /\n      - \.\/\.generated\/certs\/conformance-nginx\.key:\/etc\/ssl\/private\/nginx-selfsigned\.key:ro\n/);
      assert.doesNotMatch(compose, /NODE_TLS_REJECT_UNAUTHORIZED/);
    });

    // hono-cloudflare and nextjs-vercel start with `pnpm start`. pnpm 11 and
    // later check node_modules against the lockfile before running a script;
    // the workspace was installed on the host at another path and is mounted
    // read-only, so the check finds it out of sync and stops the OP, and it
    // could not install there anyway.
    it('should run the pnpm start commands without checking the dependencies of the mounted workspace', () => {
      const compose = readFileSync(join(scriptDir, '../docker-compose.yml'), 'utf8');

      assert.match(compose, /\n      pnpm_config_verify_deps_before_run: "false"\n/);
    });
  });
});

describe('resolveSampleApp', () => {
  describe('sample app selection', () => {
    it('should resolve supported sample app metadata', () => {
      assert.deepEqual(resolveSampleApp('fastify-flyio'), {
        name: 'fastify-flyio',
        displayName: 'Fastify',
        packageName: '@maronn-openid-connect/sample-fastify-flyio',
        defaultStartCommand: 'node samples/fastify-flyio/dist/server.js',
      });
    });

    it('should reject unsupported sample app names', () => {
      assert.throws(
        () => resolveSampleApp('not-a-sample'),
        {
          message: 'Unsupported CONFORMANCE_SAMPLE_APP "not-a-sample". Expected one of: hono-cloudflare, express-flyio, fastify-flyio, nextjs-vercel',
        },
      );
    });
  });
});

describe('opTestPlan', () => {
  describe('Basic OP plan', () => {
    it('should run every module of the plan by default', () => {
      assert.equal(opTestPlan(), BASIC_OP_TEST_PLAN);
    });

    // The three modules wait for a screenshot (manual review), which an
    // unattended run never uploads: the runner gives each of them 240 s.
    it('should select every module but the manual review ones when they are skipped', () => {
      assert.equal(
        opTestPlan({ skipManualReview: true }),
        'oidcc-basic-certification-test-plan[server_metadata=discovery][client_registration=static_client]:' +
          'oidcc-server,oidcc-response-type-missing,oidcc-idtoken-signature,oidcc-idtoken-unsigned,' +
          'oidcc-userinfo-get,oidcc-userinfo-post-header,oidcc-userinfo-post-body,' +
          'oidcc-ensure-request-without-nonce-succeeds-for-code-flow,oidcc-scope-profile,oidcc-scope-email,' +
          'oidcc-scope-address,oidcc-scope-phone,oidcc-scope-all,oidcc-alternate-happy-flow,' +
          'oidcc-display-page,oidcc-display-popup,oidcc-prompt-none-not-logged-in,oidcc-prompt-none-logged-in,' +
          'oidcc-max-age-10000,oidcc-ensure-request-with-unknown-parameter-succeeds,oidcc-id-token-hint,' +
          'oidcc-login-hint,oidcc-ui-locales,oidcc-claims-locales,oidcc-ensure-request-with-acr-values-succeeds,' +
          'oidcc-codereuse,oidcc-codereuse-30seconds,oidcc-ensure-post-request-succeeds,' +
          'oidcc-server-client-secret-post,oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported,' +
          'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported,oidcc-claims-essential,' +
          'oidcc-ensure-request-object-with-redirect-uri,oidcc-refresh-token,' +
          'oidcc-ensure-request-with-valid-pkce-succeeds',
      );
    });

    it('should put the plan of the run into the artifacts', () => {
      const artifacts = createOpConformanceArtifacts({ skipManualReview: true });

      assert.equal(artifacts.testPlan, opTestPlan({ skipManualReview: true }));
    });
  });

  describe('Implicit OP plan', () => {
    it('should run every module of the plan when the manual review ones are kept', () => {
      assert.equal(IMPLICIT_OP_TEST_PLAN, 'oidcc-implicit-certification-test-plan[server_metadata=discovery][client_registration=static_client]');
      assert.equal(opTestPlan({ plan: 'implicit' }), IMPLICIT_OP_TEST_PLAN);
    });

    // run-test-plan.py takes one module of the plan for each time the selection
    // names it, so a module the plan runs with id_token and with id_token token
    // is named twice.
    it('should select each automated module once for each response type it runs with when the manual review ones are skipped', () => {
      const perResponseType =
        'oidcc-server,oidcc-idtoken-signature,oidcc-ensure-request-without-nonce-fails,' +
        'oidcc-scope-profile,oidcc-scope-email,oidcc-scope-address,oidcc-scope-phone,oidcc-scope-all,' +
        'oidcc-alternate-happy-flow,oidcc-display-page,oidcc-display-popup,' +
        'oidcc-prompt-none-not-logged-in,oidcc-prompt-none-logged-in,oidcc-max-age-10000,' +
        'oidcc-ensure-request-with-unknown-parameter-succeeds,oidcc-id-token-hint,oidcc-login-hint,' +
        'oidcc-ui-locales,oidcc-claims-locales,oidcc-ensure-request-with-acr-values-succeeds,' +
        'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported,' +
        'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported,' +
        'oidcc-ensure-request-object-with-redirect-uri,oidcc-claims-essential';

      assert.equal(
        opTestPlan({ plan: 'implicit', skipManualReview: true }),
        'oidcc-implicit-certification-test-plan[server_metadata=discovery][client_registration=static_client]:' +
          `${perResponseType},${perResponseType},` +
          'oidcc-userinfo-get,oidcc-userinfo-post-header,oidcc-userinfo-post-body,oidcc-response-type-missing',
      );
    });

    it('should put the plan of the run into the artifacts', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'implicit', skipManualReview: true });

      assert.equal(artifacts.testPlan, opTestPlan({ plan: 'implicit', skipManualReview: true }));
    });
  });

  describe('Hybrid OP plan', () => {
    it('should run every module of the plan when the manual review ones are kept', () => {
      assert.equal(HYBRID_OP_TEST_PLAN, 'oidcc-hybrid-certification-test-plan[server_metadata=discovery][client_registration=static_client]');
      assert.equal(opTestPlan({ plan: 'hybrid' }), HYBRID_OP_TEST_PLAN);
    });

    // run-test-plan.py takes one module of the plan for each time the selection
    // names it, so a module the plan runs with each response type is named
    // three times. The run of code id_token also has the modules the plan runs
    // once (oidcc-response-type-missing, oidcc-alternate-happy-flow,
    // oidcc-ensure-request-with-valid-pkce-succeeds), and code token runs
    // oidcc-ensure-request-without-nonce-succeeds-for-code-flow in place of
    // oidcc-ensure-request-without-nonce-fails (OIDC Core 1.0 §3.3.2.11).
    it('should select each automated module once for each response type it runs with when the manual review ones are skipped', () => {
      const shared = () =>
        'oidcc-scope-profile,oidcc-scope-email,oidcc-scope-address,oidcc-scope-phone,oidcc-scope-all,' +
        'oidcc-display-page,oidcc-display-popup,oidcc-prompt-none-not-logged-in,oidcc-prompt-none-logged-in,' +
        'oidcc-max-age-10000,oidcc-ensure-request-with-unknown-parameter-succeeds,oidcc-id-token-hint,' +
        'oidcc-login-hint,oidcc-ui-locales,oidcc-claims-locales,oidcc-ensure-request-with-acr-values-succeeds,' +
        'oidcc-codereuse,oidcc-codereuse-30seconds,oidcc-server-client-secret-post,' +
        'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported,' +
        'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported,oidcc-claims-essential,' +
        'oidcc-ensure-request-object-with-redirect-uri,oidcc-refresh-token';

      const userInfo = 'oidcc-userinfo-get,oidcc-userinfo-post-header,oidcc-userinfo-post-body';
      const codeIdToken =
        `oidcc-server,oidcc-response-type-missing,oidcc-idtoken-signature,${userInfo},` +
        'oidcc-ensure-request-without-nonce-fails,' +
        'oidcc-scope-profile,oidcc-scope-email,oidcc-scope-address,oidcc-scope-phone,oidcc-scope-all,' +
        'oidcc-alternate-happy-flow,oidcc-display-page,oidcc-display-popup,oidcc-prompt-none-not-logged-in,' +
        'oidcc-prompt-none-logged-in,oidcc-max-age-10000,oidcc-ensure-request-with-unknown-parameter-succeeds,' +
        'oidcc-id-token-hint,oidcc-login-hint,oidcc-ui-locales,oidcc-claims-locales,' +
        'oidcc-ensure-request-with-acr-values-succeeds,oidcc-codereuse,oidcc-codereuse-30seconds,' +
        'oidcc-server-client-secret-post,' +
        'oidcc-request-uri-unsigned-supported-correctly-or-rejected-as-unsupported,' +
        'oidcc-unsigned-request-object-supported-correctly-or-rejected-as-unsupported,oidcc-claims-essential,' +
        'oidcc-ensure-request-object-with-redirect-uri,oidcc-refresh-token,' +
        'oidcc-ensure-request-with-valid-pkce-succeeds';
      const codeToken =
        `oidcc-server,oidcc-idtoken-signature,${userInfo},` +
        `oidcc-ensure-request-without-nonce-succeeds-for-code-flow,${shared()}`;
      const codeIdTokenToken =
        `oidcc-server,oidcc-idtoken-signature,${userInfo},oidcc-ensure-request-without-nonce-fails,${shared()}`;

      assert.equal(
        opTestPlan({ plan: 'hybrid', skipManualReview: true }),
        'oidcc-hybrid-certification-test-plan[server_metadata=discovery][client_registration=static_client]:' +
          `${codeIdToken},${codeToken},${codeIdTokenToken}`,
      );
    });

    it('should put the plan of the run into the artifacts', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'hybrid', skipManualReview: true });

      assert.equal(artifacts.testPlan, opTestPlan({ plan: 'hybrid', skipManualReview: true }));
    });
  });

  describe('Dynamic OP plan', () => {
    // The plan fixes server_metadata=discovery, client_registration=dynamic_client,
    // client_auth_type=private_key_jwt and response_mode=default itself, and
    // the suite refuses a plan that sets them again; response_type is the
    // tester's choice.
    it('should run every module of the plan when the manual review ones are kept', () => {
      assert.equal(DYNAMIC_OP_TEST_PLAN, 'oidcc-dynamic-certification-test-plan[response_type=code]');
      assert.equal(opTestPlan({ plan: 'dynamic' }), DYNAMIC_OP_TEST_PLAN);
    });

    // Six modules wait for a screenshot and oidcc-server-rotate-keys for a
    // person to rotate the keys and press Start.
    it('should select the sixteen automated modules when the manual review ones are skipped', () => {
      assert.equal(
        opTestPlan({ plan: 'dynamic', skipManualReview: true }),
        `${DYNAMIC_OP_TEST_PLAN}:` +
          'oidcc-idtoken-rs256,oidcc-idtoken-unsigned,oidcc-userinfo-rs256,oidcc-redirect-uri-query-OK,' +
          'oidcc-redirect-uri-regfrag,oidcc-discovery-endpoint-verification,oidcc-server,' +
          'oidcc-registration-jwks-uri,oidcc-registration-sector-uri,oidcc-registration-sector-bad,' +
          'oidcc-refresh-token-rp-key-rotation,oidcc-request-uri-unsigned,oidcc-request-uri-signed-rs256,' +
          'oidcc-ensure-request-object-with-redirect-uri,oidcc-refresh-token,' +
          'oidcc-ensure-client-assertion-with-iss-aud-succeeds',
      );
    });

    // RFC 7591: the suite registers its clients, so the OP has none of its own.
    it('should register no static client and name the clients the suite registers', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'dynamic' });

      assert.deepEqual(artifacts.clients, []);
      assert.deepEqual(artifacts.config.client, { client_name: 'maronn-dynamic-op-client' });
      assert.deepEqual(artifacts.config.client2, { client_name: 'maronn-dynamic-op-client-2' });
      assert.equal(artifacts.config.alias, 'maronn-dynamic-op');
      assert.deepEqual(artifacts.config.browser, createOpConformanceArtifacts().config.browser);
    });

    // oidcc-discovery-endpoint-verification warns about metadata outside
    // RFC 8414 and OpenID Connect Discovery 1.0 unless the configuration names
    // it. hono-cloudflare is generated with id-jag, whose two fields come from
    // draft-ietf-oauth-identity-assertion-authz-grant §7.
    it('should let the suite accept the id-jag metadata of hono-cloudflare', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'dynamic', sampleApp: 'hono-cloudflare' });

      assert.deepEqual(artifacts.config.server, {
        discoveryUrl: 'https://op-tls:3443/.well-known/openid-configuration',
        allow_unexpected_metadata_fields: [
          'identity_chaining_requested_token_types_supported',
          'authorization_grant_profiles_supported',
        ],
      });
    });

    // The certification allows the three to be skipped: the OP issues no
    // unsigned ID Token (alg=none) and no pairwise subject. run-test-plan.py
    // fails a run with a skip it was not told to expect.
    it('should expect the suite to skip the modules of alg=none ID Tokens and of pairwise subjects', () => {
      assert.deepEqual(createOpConformanceArtifacts({ plan: 'dynamic' }).expectedSkips, [
        { 'test-name': 'oidcc-idtoken-unsigned', variant: '*', 'configuration-filename': '*dynamic-op-config.json' },
        { 'test-name': 'oidcc-registration-sector-uri', variant: '*', 'configuration-filename': '*dynamic-op-config.json' },
        { 'test-name': 'oidcc-registration-sector-bad', variant: '*', 'configuration-filename': '*dynamic-op-config.json' },
      ]);
    });

    it('should name no extension metadata for a sample generated without id-jag', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'dynamic', sampleApp: 'express-flyio' });

      assert.deepEqual(artifacts.config.server, { discoveryUrl: 'https://op-tls:3443/.well-known/openid-configuration' });
    });
  });

  describe('Config OP plan', () => {
    it('should run the discovery module of the plan', () => {
      assert.equal(CONFIG_OP_TEST_PLAN, 'oidcc-config-certification-test-plan');
      assert.equal(opTestPlan({ plan: 'config', skipManualReview: true }), `${CONFIG_OP_TEST_PLAN}:oidcc-discovery-endpoint-verification`);
    });

    it('should register no static client', () => {
      assert.deepEqual(createOpConformanceArtifacts({ plan: 'config' }).clients, []);
    });

    it('should expect no skipped module', () => {
      assert.deepEqual(createOpConformanceArtifacts({ plan: 'config' }).expectedSkips, []);
    });

    it('should let the suite accept the id-jag metadata of hono-cloudflare', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'config', sampleApp: 'hono-cloudflare' });

      assert.deepEqual(artifacts.config.server.allow_unexpected_metadata_fields, [
        'identity_chaining_requested_token_types_supported',
        'authorization_grant_profiles_supported',
      ]);
    });
  });

  describe('Form Post OP plans', () => {
    // server_metadata and client_registration are left to the tester, as in
    // the Basic OP, Implicit OP and Hybrid OP plans whose modules they run.
    it('should run every module of each plan when the manual review ones are kept', () => {
      assert.equal(
        FORMPOST_BASIC_OP_TEST_PLAN,
        'oidcc-formpost-basic-certification-test-plan[server_metadata=discovery][client_registration=static_client]',
      );
      assert.equal(
        FORMPOST_IMPLICIT_OP_TEST_PLAN,
        'oidcc-formpost-implicit-certification-test-plan[server_metadata=discovery][client_registration=static_client]',
      );
      assert.equal(
        FORMPOST_HYBRID_OP_TEST_PLAN,
        'oidcc-formpost-hybrid-certification-test-plan[server_metadata=discovery][client_registration=static_client]',
      );
      assert.equal(opTestPlan({ plan: 'formpost-basic' }), FORMPOST_BASIC_OP_TEST_PLAN);
      assert.equal(opTestPlan({ plan: 'formpost-implicit' }), FORMPOST_IMPLICIT_OP_TEST_PLAN);
      assert.equal(opTestPlan({ plan: 'formpost-hybrid' }), FORMPOST_HYBRID_OP_TEST_PLAN);
    });

    // The plans have the modules of the plans they run with
    // response_mode=form_post, so a run selects the same modules, each once for
    // each response type it runs with, and leaves out the same manual review
    // ones.
    it('should select the automated modules of the plan whose modules each one runs when the manual review ones are skipped', () => {
      for (const [plan, basePlan] of [
        ['formpost-basic', 'basic'],
        ['formpost-implicit', 'implicit'],
        ['formpost-hybrid', 'hybrid'],
      ]) {
        const selection = (testPlan) => testPlan.slice(testPlan.indexOf(':') + 1);
        const automated = opTestPlan({ plan, skipManualReview: true });

        assert.equal(automated.startsWith(`oidcc-${plan}-certification-test-plan[`), true);
        assert.equal(selection(automated), selection(opTestPlan({ plan: basePlan, skipManualReview: true })));
        for (const module of ['oidcc-prompt-login', 'oidcc-max-age-1', 'oidcc-ensure-registered-redirect-uri']) {
          assert.equal(selection(automated).split(',').includes(module), false);
        }
      }
    });

    it('should write the suite configuration of the plan under the name of the plan', async () => {
      const outDir = await mkdtemp(join(tmpdir(), 'maronn-conformance-'));
      try {
        const written = await writeOpConformanceArtifacts({ plan: 'formpost-hybrid', outDir });

        assert.equal(written.paths.configPath, join(outDir, 'formpost-hybrid-op-config.json'));
        assert.equal(await readFile(join(outDir, 'test-plan.txt'), 'utf8'), `${FORMPOST_HYBRID_OP_TEST_PLAN}\n`);
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });
  });

  describe('FAPI 2.0 Security Profile plan', () => {
    const selection = (testPlan) => testPlan.slice(`${FAPI2_OP_TEST_PLAN}:`.length).split(',');

    // FAPI2SPFinalTestPlan of the conformance suite fixes
    // fapi_request_method=unsigned and fapi_response_mode=plain_response, and
    // the suite refuses a plan that sets them again.
    it('should choose private_key_jwt, DPoP, OpenID Connect and the plain profile, and no variant the plan fixes', () => {
      assert.equal(
        FAPI2_OP_TEST_PLAN,
        'fapi2-security-profile-final-test-plan[openid=openid_connect][client_auth_type=private_key_jwt][sender_constrain=dpop][fapi_profile=plain_fapi]',
      );
      assert.equal(opTestPlan({ plan: 'fapi2' }), FAPI2_OP_TEST_PLAN);
    });

    it('should select the forty-eight automated modules when the manual review ones are skipped', () => {
      const automated = selection(opTestPlan({ plan: 'fapi2', skipManualReview: true }));

      assert.equal(automated.length, 48);
      assert.equal(new Set(automated).size, 48);
      assert.equal(automated[0], 'fapi2-security-profile-final-discovery-end-point-verification');
      assert.equal(automated.includes('fapi2-security-profile-final-happy-flow'), true);
      assert.equal(automated.includes('fapi2-security-profile-final-ensure-other-scope-order-succeeds'), true);
      assert.equal(automated.includes('fapi2-security-profile-final-ensure-holder-of-key-required'), true);
      assert.equal(automated.includes('fapi2-security-profile-final-ensure-invalid-client-assertions-fail'), true);
      assert.equal(automated.includes('fapi2-security-profile-final-ensure-response-type-token-fails'), true);
      for (const module of FAPI2_OP_MANUAL_REVIEW_MODULES) {
        assert.equal(automated.includes(module), false);
      }
    });

    it('should leave out the modules that end on an error page of the OP or need a person at the login page', () => {
      assert.deepEqual(FAPI2_OP_MANUAL_REVIEW_MODULES, [
        'fapi2-security-profile-final-ensure-unsigned-authorization-request-without-using-par-fails',
        'fapi2-security-profile-final-par-attempt-reuse-request_uri',
        'fapi2-security-profile-final-par-attempt-to-use-expired-request_uri',
        'fapi2-security-profile-final-par-attempt-to-use-request_uri-for-different-client',
        'fapi2-security-profile-final-par-ensure-reused-request-uri-prior-to-auth-completion-succeeds',
      ]);
    });

    it('should register two confidential clients that authenticate with private_key_jwt and get ES256 ID Tokens', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'fapi2' });
      const callback = 'https://conformance-nginx:8443/test/a/maronn-fapi2-op/callback';

      assert.deepEqual(artifacts.clients, [
        {
          clientId: 'oidf-fapi2-client',
          redirectUris: [callback, `${callback}?dummy1=lorem&dummy2=ipsum`],
          clientType: 'confidential',
          grantTypes: ['authorization_code', 'refresh_token'],
          tokenEndpointAuthMethods: ['private_key_jwt'],
          responseTypes: ['code'],
          keys: { private_key_jwt: { keys: [FAPI2_CLIENT_PUBLIC_JWKS[0]] } },
          tokenEndpointAuthSigningAlg: 'ES256',
          idTokenSignedResponseAlg: 'ES256',
        },
        {
          clientId: 'oidf-fapi2-client-2',
          redirectUris: [callback, `${callback}?dummy1=lorem&dummy2=ipsum`],
          clientType: 'confidential',
          grantTypes: ['authorization_code', 'refresh_token'],
          tokenEndpointAuthMethods: ['private_key_jwt'],
          responseTypes: ['code'],
          keys: { private_key_jwt: { keys: [FAPI2_CLIENT_PUBLIC_JWKS[1]] } },
          tokenEndpointAuthSigningAlg: 'ES256',
          idTokenSignedResponseAlg: 'ES256',
        },
      ]);
    });

    // The run checks the setting of the OP, not the registration of a
    // client: without dpop_bound_access_tokens, a token request without a
    // DPoP proof is rejected by requireSenderConstrainedAccessTokens alone
    // (invalid_request), which is what
    // fapi2-security-profile-final-ensure-holder-of-key-required then sees.
    it('should not register dpop_bound_access_tokens on the clients', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'fapi2' });

      for (const client of artifacts.clients) {
        assert.equal('dpopBoundAccessTokens' in client, false);
      }
    });

    it('should register only the public half of each client key on the OP', () => {
      assert.equal(FAPI2_CLIENT_PUBLIC_JWKS.length, 2);
      FAPI2_CLIENT_PUBLIC_JWKS.forEach((publicJwk, index) => {
        const privateJwk = FAPI2_CLIENT_PRIVATE_JWKS[index];
        assert.equal('d' in publicJwk, false);
        assert.equal(typeof privateJwk.d, 'string');
        assert.deepEqual(publicJwk, {
          kty: 'EC',
          crv: 'P-256',
          x: privateJwk.x,
          y: privateJwk.y,
          alg: 'ES256',
          use: 'sig',
          kid: privateJwk.kid,
        });
      });
      assert.notEqual(FAPI2_CLIENT_PUBLIC_JWKS[0].x, FAPI2_CLIENT_PUBLIC_JWKS[1].x);
    });

    it('should give each FAPI client two scopes to reverse, its private key and the DPoP algorithm', () => {
      const { config } = createOpConformanceArtifacts({ plan: 'fapi2' });

      assert.deepEqual(config.client, {
        client_id: 'oidf-fapi2-client',
        scope: 'openid profile',
        jwks: { keys: [FAPI2_CLIENT_PRIVATE_JWKS[0]] },
        dpop_signing_alg: 'ES256',
      });
      assert.deepEqual(config.client2, {
        client_id: 'oidf-fapi2-client-2',
        scope: 'openid profile',
        jwks: { keys: [FAPI2_CLIENT_PRIVATE_JWKS[1]] },
        dpop_signing_alg: 'ES256',
      });
      assert.deepEqual(config.resource, { resourceUrl: 'https://op-tls:3443/userinfo' });
      assert.equal(config.alias, 'maronn-fapi2-op');
    });

    it('should let the suite accept the id-jag metadata of hono-cloudflare in the discovery module of the plan', () => {
      const { config } = createOpConformanceArtifacts({ plan: 'fapi2' });

      assert.deepEqual(config.server, {
        discoveryUrl: 'https://op-tls:3443/.well-known/openid-configuration',
        allow_unexpected_metadata_fields: [
          'identity_chaining_requested_token_types_supported',
          'authorization_grant_profiles_supported',
        ],
      });
    });

    // The OP asks a user who already approved a client nothing, and testuser
    // approves the clients in the modules before this one.
    it('should sign in as the other user and deny the consent in the module where the user rejects', () => {
      const { config } = createOpConformanceArtifacts({ plan: 'fapi2' });

      assert.deepEqual(Object.keys(config.override), ['fapi2-security-profile-final-user-rejects-authentication']);
      const [automation] = config.override['fapi2-security-profile-final-user-rejects-authentication'].browser;
      assert.deepEqual(automation.tasks[0].commands[0], ['text', 'name', 'username', 'otheruser', 'optional']);
      assert.deepEqual(automation.tasks[1].commands, [['click', 'css', 'button[name="action"][value="deny"]']]);
      assert.deepEqual(config.browser[0].tasks[0].commands[0], ['text', 'name', 'username', 'testuser', 'optional']);
      assert.deepEqual(config.browser[0].tasks[1].commands, [['click', 'css', 'button[name="action"][value="approve"]']]);
    });

    it('should keep the configuration of the other plans without a resource and without overrides', () => {
      const { config } = createOpConformanceArtifacts({ plan: 'basic' });

      assert.equal('resource' in config, false);
      assert.equal('override' in config, false);
    });

    it('should expect the suite to skip the module of the mTLS alias and the module of RS256 client assertions', () => {
      assert.deepEqual(
        createOpConformanceArtifacts({ plan: 'fapi2' }).expectedSkips.map((skip) => skip['test-name']),
        [
          'fapi2-security-profile-final-ensure-holder-of-key-required-at-non-alias-token-endpoint',
          'fapi2-security-profile-final-ensure-signed-client-assertion-with-RS256-fails',
        ],
      );
    });

    // hono-cloudflare is generated with the frontchannel-logout and
    // backchannel-logout features, so its ID Tokens carry sid, a claim the
    // suite does not know. run-test-plan.py fails a run with a WARNING it was
    // not told to expect.
    it('should expect the warning about the unknown sid claim in the module that checks the ID Token claims', () => {
      assert.deepEqual(createOpConformanceArtifacts({ plan: 'fapi2' }).expectedFailures, [
        {
          'test-name': 'fapi2-security-profile-final-test-claims-parameter-identity-claims',
          variant: '*',
          'configuration-filename': '*fapi2-op-config.json',
          'current-block': '*',
          condition: 'CheckForUnexpectedClaimsInIdToken',
          'expected-result': 'warning',
          comment: 'The sid claim of Front-Channel Logout 1.0 §3 and Back-Channel Logout 1.0 §2.1, which the suite does not know',
        },
      ]);
    });

    it('should keep the module of the expected warning in the unattended run', () => {
      const [expected] = createOpConformanceArtifacts({ plan: 'fapi2' }).expectedFailures;
      const selection = opTestPlan({ plan: 'fapi2', skipManualReview: true }).split(':')[1].split(',');

      assert.equal(selection.includes(expected['test-name']), true);
    });

    it('should expect no warning in the plans of OpenID Connect Core and of the logout profiles', () => {
      for (const plan of ['basic', 'implicit', 'hybrid', 'dynamic', 'config', 'formpost-basic', 'rp-initiated-logout', 'backchannel-logout']) {
        assert.deepEqual(createOpConformanceArtifacts({ plan }).expectedFailures, [], plan);
      }
    });

    // Only hono-cloudflare is generated with the par and dpop features and
    // reads OIDC_FAPI2_SECURITY_PROFILE.
    it('should refuse a sample that cannot run as an authorization server of the profile', () => {
      assert.throws(
        () => createOpConformanceArtifacts({ plan: 'fapi2', sampleApp: 'express-flyio' }),
        { message: 'CONFORMANCE_PLAN "fapi2" runs only on: hono-cloudflare (not on "express-flyio")' },
      );
    });

    it('should write the suite configuration of the plan under the name of the plan', async () => {
      const outDir = await mkdtemp(join(tmpdir(), 'maronn-conformance-'));
      try {
        const written = await writeOpConformanceArtifacts({ plan: 'fapi2', outDir });

        assert.equal(written.paths.configPath, join(outDir, 'fapi2-op-config.json'));
        assert.equal(await readFile(join(outDir, 'test-plan.txt'), 'utf8'), `${FAPI2_OP_TEST_PLAN}\n`);
      } finally {
        await rm(outDir, { recursive: true, force: true });
      }
    });
  });
});

describe('logout plans', () => {
  const suiteBase = 'https://conformance-nginx:8443/test/a';

  describe('test plans', () => {
    // connect_op_logout_testing: a logout profile is run for every response
    // type the OP supports, and each plan fixes every other variant but
    // client_registration.
    it('should run each logout plan once for every response type of the OP with the static client', () => {
      for (const [plan, testPlan] of [
        ['rp-initiated-logout', RP_INITIATED_LOGOUT_OP_TEST_PLAN],
        ['session-management', SESSION_MANAGEMENT_OP_TEST_PLAN],
        ['frontchannel-logout', FRONTCHANNEL_LOGOUT_OP_TEST_PLAN],
        ['backchannel-logout', BACKCHANNEL_LOGOUT_OP_TEST_PLAN],
      ]) {
        assert.deepEqual(
          opTestPlan({ plan }).split('\n'),
          LOGOUT_RESPONSE_TYPES.map((responseType) => `${testPlan}[response_type=${responseType}][client_registration=static_client]`),
        );
      }
      assert.deepEqual(LOGOUT_RESPONSE_TYPES, ['code', 'id_token', 'id_token token', 'code id_token', 'code token', 'code id_token token']);
    });

    it('should run a logout plan with the response types of CONFORMANCE_RESPONSE_TYPES only, in the order of the plan', () => {
      assert.equal(
        opTestPlan({ plan: 'backchannel-logout', responseTypes: ['code id_token', 'code'] }),
        [
          `${BACKCHANNEL_LOGOUT_OP_TEST_PLAN}[response_type=code][client_registration=static_client]`,
          `${BACKCHANNEL_LOGOUT_OP_TEST_PLAN}[response_type=code id_token][client_registration=static_client]`,
        ].join('\n'),
      );
    });

    it('should reject a response type the OP does not support, and response types for a plan that fixes its own', () => {
      assert.throws(() => opTestPlan({ plan: 'rp-initiated-logout', responseTypes: ['token'] }), /runs with these response types only/);
      assert.throws(() => opTestPlan({ plan: 'basic', responseTypes: ['code'] }), /applies to the logout plans only/);
    });
  });

  describe('static client', () => {
    // The module summaries of the suite: a static client registers the URLs
    // the suite serves under the alias, /post_logout_redirect for every module
    // and /frontchannel_logout or /backchannel_logout in their plans.
    it('should give the client of the Back-Channel Logout OP plan its post_logout_redirect_uri and backchannel_logout_uri', () => {
      const artifacts = createOpConformanceArtifacts({ plan: 'backchannel-logout' });
      const base = `${suiteBase}/maronn-backchannel-logout-op`;

      assert.deepEqual(artifacts.clients, [
        {
          clientId: 'oidf-logout-client',
          clientSecret: 'oidf-logout-client-secret',
          redirectUris: [`${base}/callback`, `${base}/callback?dummy1=lorem&dummy2=ipsum`],
          clientType: 'confidential',
          grantTypes: ['authorization_code', 'implicit', 'refresh_token'],
          tokenEndpointAuthMethods: ['client_secret_basic'],
          responseTypes: LOGOUT_RESPONSE_TYPES,
          keys: artifacts.clients[0].keys,
          postLogoutRedirectUris: [`${base}/post_logout_redirect`],
          backchannelLogoutUri: `${base}/backchannel_logout`,
          backchannelLogoutSessionRequired: true,
        },
      ]);
      assert.equal(artifacts.config.client.client_id, 'oidf-logout-client');
      assert.equal(artifacts.config.client.client_secret, 'oidf-logout-client-secret');
    });

    it('should give the client of the Front-Channel Logout OP plan its frontchannel_logout_uri, and the other plans neither', () => {
      const front = createOpConformanceArtifacts({ plan: 'frontchannel-logout' }).clients[0];
      const base = `${suiteBase}/maronn-frontchannel-logout-op`;

      assert.equal(front.frontchannelLogoutUri, `${base}/frontchannel_logout`);
      assert.equal(front.frontchannelLogoutSessionRequired, true);
      assert.equal(front.backchannelLogoutUri, undefined);
      for (const plan of ['rp-initiated-logout', 'session-management']) {
        const client = createOpConformanceArtifacts({ plan }).clients[0];

        assert.deepEqual(client.postLogoutRedirectUris, [`${suiteBase}/maronn-${plan}-op/post_logout_redirect`]);
        assert.equal(client.frontchannelLogoutUri, undefined);
        assert.equal(client.backchannelLogoutUri, undefined);
      }
    });
  });

  describe('browser automation', () => {
    it('should confirm the logout where the OP asks and wait for the post_logout_redirect_uri of the suite', () => {
      const { browser } = createOpConformanceArtifacts({ plan: 'frontchannel-logout' }).config;
      const logout = browser.find((entry) => entry.match === 'https://op-tls:3443/logout*');

      assert.deepEqual(logout.tasks.map((task) => task.task), ['Confirm logout', 'Wait for the post_logout_redirect_uri', 'Verify Complete']);
      assert.deepEqual(logout.tasks[0].commands, [['click', 'css', 'button[type="submit"]', 'optional']]);
      assert.deepEqual(logout.tasks[1].commands, [['wait', 'match', '^https://conformance-nginx:8443/test/.*/post_logout_redirect', 10]]);
    });

    // OIDC Session Management 1.0 §3.1, §3.2: the iframes of the session check
    // page of the suite exchange the session state and send the browser on.
    it('should wait on the session check pages of the suite for the Session OP plan only', () => {
      const session = createOpConformanceArtifacts({ plan: 'session-management' }).config.browser;
      const check = session.find((entry) => entry.match === 'https://conformance-nginx:8443/test/*session_verify*');

      assert.deepEqual(check.tasks[0].commands, [['wait', 'match', '^https://conformance-nginx:8443/test/.*session_result', 10]]);
      assert.equal(
        createOpConformanceArtifacts({ plan: 'rp-initiated-logout' }).config.browser.some((entry) => entry.match.includes('session_verify')),
        false,
      );
    });

    // The RP-Initiated Logout OP modules that want a screenshot: the OP shows
    // a confirmation or an error instead of redirecting, or the logged-out
    // screen when no post_logout_redirect_uri is used.
    it('should hand the logout screens the RP-Initiated Logout OP modules want a screenshot of to their placeholders', () => {
      const { override } = createOpConformanceArtifacts({ plan: 'rp-initiated-logout' }).config;
      const lastTaskOf = (module) => override[module].browser.find((entry) => entry.match === 'https://op-tls:3443/logout*').tasks.at(-1);

      assert.deepEqual(Object.keys(override).sort(), [
        'oidcc-rp-initiated-logout-bad-id-token-hint',
        'oidcc-rp-initiated-logout-bad-post-logout-redirect-uri',
        'oidcc-rp-initiated-logout-modified-id-token-hint',
        'oidcc-rp-initiated-logout-no-id-token-hint',
        'oidcc-rp-initiated-logout-no-params',
        'oidcc-rp-initiated-logout-no-post-logout-redirect-uri',
        'oidcc-rp-initiated-logout-only-state',
        'oidcc-rp-initiated-logout-query-added-to-post-logout-redirect-uri',
      ]);
      assert.deepEqual(lastTaskOf('oidcc-rp-initiated-logout-bad-post-logout-redirect-uri').commands, [
        ['wait', 'xpath', '//*', 10, 'Do you want to log out of the OpenID Provider\\?', 'update-image-placeholder'],
      ]);
      assert.deepEqual(lastTaskOf('oidcc-rp-initiated-logout-no-params').commands, [
        ['wait', 'xpath', '//*', 10, 'You have been logged out\\.', 'update-image-placeholder'],
      ]);
    });
  });

  describe('run scripts', () => {
    // The logout plans run the code of the response types that return one
    // without PKCE, as the Basic OP plan does.
    it('should enable non-PKCE authorization code flow for the logout plans', () => {
      const runScript = readFileSync(join(scriptDir, 'run-op.sh'), 'utf8');

      assert.match(
        runScript,
        /\n  rp-initiated-logout\|session-management\|frontchannel-logout\|backchannel-logout\)\n(?:    #.*\n)*    DEFAULT_ALLOW_NON_PKCE_AUTHORIZATION_CODE_FLOW=1\n/,
      );
      assert.match(runScript, /CONFORMANCE_RESPONSE_TYPES="\$\{CONFORMANCE_RESPONSE_TYPES:-\}"/);
    });

    // run-test-plan.py takes one <plan> <configuration> pair for each plan.
    it('should pass every line of the test plan with the configuration of the run', () => {
      const runnerScript = readFileSync(join(scriptDir, 'run-suite-runner.sh'), 'utf8');

      assert.match(runnerScript, /plan_arguments\+=\("\$\{plan\}" "\$\{CONFIG_PATH\}"\)/);
      assert.match(runnerScript, /"\$\{plan_arguments\[@\]\}"/);
    });
  });
});
