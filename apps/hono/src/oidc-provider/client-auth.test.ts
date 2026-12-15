import { TokenError, signJwt, type Jwk, type SigningKey, type TokenClientInfo } from '@maronn-openid-connect/core';
import { describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER, providerDependencies } from '../test-support/context.js';
import { signRs256Jwt } from '../test-support/feature-endpoints.js';
import { rs256Key } from '../test-support/keys.js';
import {
  clientAssertionAudiencesOf,
  rejectPublicClient,
  requireStringAudienceWhenIssuerOnly,
  verifyPresentedClientCredential,
  verifyPrivateKeyJwtAssertion,
} from './client-auth.js';
import { registerClient } from './db/memory/clients.js';

const CLIENT: TokenClientInfo = { clientId: 'pkjwt-client', tokenEndpointAuthMethods: ['private_key_jwt'] };

let jtiCount = 0;

/** The claims of a client assertion for the token endpoint (OIDC Core 1.0 §9), each with a jti of its own. */
function assertionClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: 'pkjwt-client',
    sub: 'pkjwt-client',
    aud: `${TEST_ISSUER}/token`,
    exp: now + 60,
    iat: now,
    jti: `jti-${(jtiCount += 1)}`,
    ...overrides,
  };
}

/** A provider with pkjwt-client, whose private_key_jwt key is `key`. */
async function contextWithClient(key: SigningKey) {
  const context = await providerDependencies();
  await registerClient(context.db, {
    ...CLIENT,
    redirectUris: ['https://rp.example.com/callback'],
    keys: { private_key_jwt: { keys: [{ ...(key.publicJwk as Jwk), kid: key.keyId }] } },
  });
  return context;
}

describe('verifyPrivateKeyJwtAssertion', () => {
  // OIDC Core 1.0 §9: aud is the token endpoint URL.
  it('should accept an assertion signed with the registered key for the token endpoint', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, await signRs256Jwt(assertionClaims(), key), '/token')).resolves.toBeUndefined();
  });

  // RFC 7523 §3: the issuer identifies the authorization server too.
  it('should accept an assertion whose aud is the issuer', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const assertion = await signRs256Jwt(assertionClaims({ aud: TEST_ISSUER }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/introspect')).resolves.toBeUndefined();
  });

  it('should reject an assertion whose aud is another endpoint of the OP', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const assertion = await signRs256Jwt(assertionClaims({ aud: `${TEST_ISSUER}/revoke` }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion aud does not identify this authorization server',
    });
  });

  // RFC 7523 §3: a replayed assertion is rejected.
  it('should reject the second use of the same assertion', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const assertion = await signRs256Jwt(assertionClaims(), key);
    await verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token');

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion has already been used',
    });
  });

  it('should reject an assertion signed with another key under the kid of the registered key', async () => {
    const { deps } = await contextWithClient(await rs256Key('pkjwt-key-1'));
    const attacker = await rs256Key('pkjwt-attacker-key');
    const assertion = await signJwt({ alg: 'RS256', kid: 'pkjwt-key-1' }, assertionClaims(), attacker.privateKey);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion signature verification failed',
    });
  });

  // OIDC Dynamic Client Registration 1.0 §2: token_endpoint_auth_signing_alg.
  it('should reject an alg other than the registered token_endpoint_auth_signing_alg before reading keys', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const findClientKeys = vi.spyOn(deps.clientKeyResolver, 'findClientKeys');

    await expect(
      verifyPrivateKeyJwtAssertion(deps, { ...CLIENT, tokenEndpointAuthSigningAlg: 'ES256' }, await signRs256Jwt(assertionClaims(), key), '/token'),
    ).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion alg does not match the registered token_endpoint_auth_signing_alg',
    });
    expect(findClientKeys).not.toHaveBeenCalled();
  });

  it('should reject an alg the OP does not accept', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await providerDependencies({ options: { config: { tokenEndpointAuthSigningAlgValuesSupported: ['ES256'] } } });

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, await signRs256Jwt(assertionClaims(), key), '/token')).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'unsupported client_assertion signing alg: RS256',
    });
  });
});

describe('verifyPresentedClientCredential', () => {
  it('should reject a registered method outside the configured allowlist', async () => {
    const { deps } = await providerDependencies({ options: { config: { allowedClientAuthMethods: ['private_key_jwt'] } } });
    const client: TokenClientInfo = { clientId: 'tls', tokenEndpointAuthMethods: ['tls_client_auth'] };
    await expect(verifyPresentedClientCredential(deps, client, { method: 'tls_client_auth', clientId: 'tls' }, '/token'))
      .rejects.toMatchObject({ error: 'invalid_client' });
  });

  it('should verify the assertion of a private_key_jwt credential', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const clientAssertion = await signRs256Jwt(assertionClaims(), key);

    await expect(
      verifyPresentedClientCredential(deps, CLIENT, { clientId: 'pkjwt-client', clientAssertion, method: 'private_key_jwt' }, '/token'),
    ).resolves.toBeUndefined();
  });

  it('should compare the secret of a client_secret_basic credential', async () => {
    const { deps } = await providerDependencies();
    const client: TokenClientInfo = { clientId: 'secret-client', clientSecret: 's3cret', tokenEndpointAuthMethods: ['client_secret_basic'] };

    const verifying = verifyPresentedClientCredential(
      deps,
      client,
      { clientId: 'secret-client', clientSecret: 'wrong', method: 'client_secret_basic' },
      '/token',
    );

    await expect(verifying).rejects.toBeInstanceOf(TokenError);
    await expect(verifying).rejects.toMatchObject({ error: 'invalid_client', errorDescription: 'Client authentication failed' });
  });
});

// RFC 8705 §5: a client of mutual TLS calls the alias of the endpoint, and names it as the audience.
describe('a client assertion for the alias of an endpoint for clients of mutual TLS', () => {
  const MTLS_TOKEN_ENDPOINT = 'https://mtls.op.example.com/token';

  it('should accept an assertion whose aud is the alias of the endpoint called', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const aliased = { ...deps, config: { ...deps.config, mtlsEndpointAliases: { token_endpoint: MTLS_TOKEN_ENDPOINT } } };
    const assertion = await signRs256Jwt(assertionClaims({ aud: MTLS_TOKEN_ENDPOINT }), key);

    await expect(verifyPrivateKeyJwtAssertion(aliased, CLIENT, assertion, '/token')).resolves.toBeUndefined();
  });

  it('should reject an assertion whose aud is the alias of another endpoint', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const aliased = { ...deps, config: { ...deps.config, mtlsEndpointAliases: { token_endpoint: MTLS_TOKEN_ENDPOINT } } };
    const assertion = await signRs256Jwt(assertionClaims({ aud: MTLS_TOKEN_ENDPOINT }), key);

    await expect(verifyPrivateKeyJwtAssertion(aliased, CLIENT, assertion, '/par')).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion aud does not identify this authorization server',
    });
  });

  it('should reject the alias when the settings name no alias', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const { deps } = await contextWithClient(key);
    const assertion = await signRs256Jwt(assertionClaims({ aud: MTLS_TOKEN_ENDPOINT }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).rejects.toMatchObject({ error: 'invalid_client' });
  });
});

// FAPI 2.0 Security Profile §5.3.2.1: "shall only accept its issuer identifier value ... as a string in the aud claim
// received in client authentication assertions".
describe('a client assertion when only the issuer is accepted as its aud', () => {
  /** The provider with pkjwt-client and requireIssuerAsClientAssertionAudience as given. */
  async function contextRequiringIssuer(key: SigningKey, requireIssuerAsClientAssertionAudience = true) {
    const context = await contextWithClient(key);
    return { ...context.deps, config: { ...context.deps.config, requireIssuerAsClientAssertionAudience } };
  }

  it('should accept an assertion whose aud is the issuer as a string', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const deps = await contextRequiringIssuer(key);
    const assertion = await signRs256Jwt(assertionClaims({ aud: TEST_ISSUER }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).resolves.toBeUndefined();
  });

  it.each([
    ['the URL of the token endpoint', `${TEST_ISSUER}/token`, '/token'],
    ['the URL of the PAR endpoint', `${TEST_ISSUER}/par`, '/par'],
    ['another string', 'https://other.example.com', '/token'],
  ])('should reject an assertion whose aud is %s with invalid_client', async (_name, aud, path) => {
    const key = await rs256Key('pkjwt-key-1');
    const deps = await contextRequiringIssuer(key);
    const assertion = await signRs256Jwt(assertionClaims({ aud }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, path)).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion aud does not identify this authorization server',
    });
  });

  it.each([
    ['an array of the issuer alone', [TEST_ISSUER]],
    ['an array of the issuer and the token endpoint', [TEST_ISSUER, `${TEST_ISSUER}/token`]],
    ['an empty array', []],
  ])('should reject an assertion whose aud is %s with invalid_client', async (_name, aud) => {
    const key = await rs256Key('pkjwt-key-1');
    const deps = await contextRequiringIssuer(key);
    const assertion = await signRs256Jwt(assertionClaims({ aud }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).rejects.toMatchObject({
      error: 'invalid_client',
      errorDescription: 'client_assertion aud must be the issuer identifier as a single string',
    });
  });

  it('should reject the alias of the endpoint for clients of mutual TLS', async () => {
    const key = await rs256Key('pkjwt-key-1');
    const base = await contextRequiringIssuer(key);
    const deps = { ...base, config: { ...base.config, mtlsEndpointAliases: { token_endpoint: 'https://mtls.op.example.com/token' } } };
    const assertion = await signRs256Jwt(assertionClaims({ aud: 'https://mtls.op.example.com/token' }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).rejects.toMatchObject({ error: 'invalid_client' });
  });

  // OIDC Core 1.0 §9 / RFC 7523 §3: without the setting, the URL of the endpoint and an array with the issuer are accepted.
  it.each([
    ['the URL of the token endpoint', `${TEST_ISSUER}/token`],
    ['an array with the issuer', [TEST_ISSUER, 'https://other.example.com']],
  ])('should accept an assertion whose aud is %s while the setting is off', async (_name, aud) => {
    const key = await rs256Key('pkjwt-key-1');
    const deps = await contextRequiringIssuer(key, false);
    const assertion = await signRs256Jwt(assertionClaims({ aud }), key);

    await expect(verifyPrivateKeyJwtAssertion(deps, CLIENT, assertion, '/token')).resolves.toBeUndefined();
  });
});

describe('clientAssertionAudiencesOf', () => {
  const config = { issuer: TEST_ISSUER, mtlsEndpointAliases: {}, requireIssuerAsClientAssertionAudience: false };

  it('should give the URL of the endpoint and the issuer', () => {
    expect(clientAssertionAudiencesOf(config, '/token')).toEqual([`${TEST_ISSUER}/token`, TEST_ISSUER]);
  });

  it('should add the alias of the endpoint for clients of mutual TLS', () => {
    const aliased = { ...config, mtlsEndpointAliases: { token_endpoint: 'https://mtls.op.example.com/token' } };

    expect(clientAssertionAudiencesOf(aliased, '/token')).toEqual([
      `${TEST_ISSUER}/token`,
      TEST_ISSUER,
      'https://mtls.op.example.com/token',
    ]);
    expect(clientAssertionAudiencesOf(aliased, '/par')).toEqual([`${TEST_ISSUER}/par`, TEST_ISSUER]);
  });

  it('should give the issuer alone when only the issuer is accepted', () => {
    const issuerOnly = { ...config, mtlsEndpointAliases: { token_endpoint: 'https://mtls.op.example.com/token' }, requireIssuerAsClientAssertionAudience: true };

    expect(clientAssertionAudiencesOf(issuerOnly, '/token')).toEqual([TEST_ISSUER]);
  });
});

describe('requireStringAudienceWhenIssuerOnly', () => {
  it.each([
    ['a string', TEST_ISSUER],
    ['a string that is not the issuer', 'https://other.example.com'],
  ])('should accept an aud that is %s', (_name, aud) => {
    expect(() => requireStringAudienceWhenIssuerOnly({ requireIssuerAsClientAssertionAudience: true }, { aud })).not.toThrow();
  });

  it.each([
    ['an array', [TEST_ISSUER]],
    ['missing', undefined],
    ['a number', 1],
  ])('should reject an aud that is %s', (_name, aud) => {
    expect(() => requireStringAudienceWhenIssuerOnly({ requireIssuerAsClientAssertionAudience: true }, { aud })).toThrow(TokenError);
  });

  it('should check nothing while the setting is off', () => {
    expect(() => requireStringAudienceWhenIssuerOnly({ requireIssuerAsClientAssertionAudience: false }, { aud: [TEST_ISSUER] })).not.toThrow();
  });
});

// FAPI 2.0 Security Profile §5.3.2.1: "shall only support confidential clients".
describe('rejectPublicClient', () => {
  it('should reject a client that used none with invalid_client when only confidential clients are supported', () => {
    let thrown: unknown;
    try {
      rejectPublicClient({ requireConfidentialClients: true }, { method: 'none' });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(TokenError);
    expect(thrown).toMatchObject({ error: 'invalid_client', errorDescription: 'This authorization server supports confidential clients only' });
  });

  it.each(['client_secret_basic', 'client_secret_post', 'private_key_jwt'] as const)('should accept a client that used %s', (method) => {
    expect(() => rejectPublicClient({ requireConfidentialClients: true }, { method })).not.toThrow();
  });

  it('should accept a public client while the setting is off', () => {
    expect(() => rejectPublicClient({ requireConfidentialClients: false }, { method: 'none' })).not.toThrow();
  });
});

describe('a public client at an endpoint that authenticates clients', () => {
  const PUBLIC_CLIENT: TokenClientInfo = { clientId: 'public-client', tokenEndpointAuthMethods: ['none'] };

  it('should be rejected with invalid_client when only confidential clients are supported', async () => {
    const { deps } = await providerDependencies({ options: { config: { requireConfidentialClients: true } } });

    await expect(
      verifyPresentedClientCredential(deps, PUBLIC_CLIENT, { clientId: 'public-client', method: 'none' }, '/token'),
    ).rejects.toMatchObject({ error: 'invalid_client', errorDescription: 'This authorization server supports confidential clients only' });
  });

  it('should be accepted while the setting is off', async () => {
    const { deps } = await providerDependencies();

    await expect(
      verifyPresentedClientCredential(deps, PUBLIC_CLIENT, { clientId: 'public-client', method: 'none' }, '/token'),
    ).resolves.toBeUndefined();
  });
});
