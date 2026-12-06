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
  FORMPOST_BASIC_OP_TEST_PLAN,
  FORMPOST_HYBRID_OP_TEST_PLAN,
  FORMPOST_IMPLICIT_OP_TEST_PLAN,
  HYBRID_OP_TEST_PLAN,
  IMPLICIT_OP_TEST_PLAN,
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
            'formpost-basic, formpost-implicit, formpost-hybrid',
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
  });
});

describe('run-suite-runner.sh', () => {
  it('should hand the expected skips of the run to run-test-plan.py', () => {
    const runnerScript = readFileSync(join(scriptDir, 'run-suite-runner.sh'), 'utf8');

    assert.match(runnerScript, /--expected-skips-file "\$\{EXPECTED_SKIPS_PATH\}"/);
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
});
