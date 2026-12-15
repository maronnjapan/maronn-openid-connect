import type { SigningKeyProvider } from '@maronn-openid-connect/core';
import { ClientRegistrationError } from '../../_oidc-provider/features/dynamic-client-registration/registration-error';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../test-support/context';
import {
  dynamicClientRegistrationConfig,
  type DynamicClientRegistrationConfig,
} from '../../_oidc-provider/features/dynamic-client-registration/config';
import { dynamicClientStore } from '../../_oidc-provider/features/dynamic-client-registration/store';
import { options } from '../../_oidc-provider/provider';
import { POST } from './route';

const REDIRECT_URIS = ['https://rp.example.com/callback'];
const defaults: DynamicClientRegistrationConfig = { ...dynamicClientRegistrationConfig };
/** The settings provider.ts builds the config of every request from. */
const providerSettings = options.config!;
const providerDefaults = { ...providerSettings };

// dynamicClientRegistrationConfig is a shared() object, and the settings of
// provider.ts are one object for the process: every test puts the settings it
// changed back.
afterEach(() => {
  Object.assign(dynamicClientRegistrationConfig, defaults);
  for (const name of Object.keys(providerSettings)) {
    delete (providerSettings as Record<string, unknown>)[name];
  }
  Object.assign(providerSettings, providerDefaults);
  vi.restoreAllMocks();
});

function configure(overrides: Partial<DynamicClientRegistrationConfig>): void {
  Object.assign(dynamicClientRegistrationConfig, overrides);
}

/** Make the signing key provider that provider.ts keeps on globalThis fail to load the keys. */
function failToLoadSigningKeys(): void {
  const registry = globalThis as typeof globalThis & { __oidcSigningKeyProvider: SigningKeyProvider };
  vi.spyOn(registry.__oidcSigningKeyProvider, 'getSigningKeys').mockRejectedValue(new Error('the key store is down'));
}

function register(metadata: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return POST(
    new Request(`${TEST_ISSUER}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(metadata),
    }),
  );
}

describe('POST /register', () => {
  // RFC 7591 §3.1 / §3.2.1: the registration answer, with the RFC 7591 §2 and
  // OIDC Dynamic Client Registration 1.0 §2 defaults applied and returned (§3.2).
  // The app generates every feature, so dpop registers dpop_bound_access_tokens with its default (RFC 9449 §5.2).
  it('should register a client and answer 201 with the issued values and the registered metadata', async () => {
    const response = await register({ redirect_uris: REDIRECT_URIS, client_name: 'Example RP', scope: 'openid profile' });

    expect(response.status).toBe(201);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual({
      client_id: expect.stringMatching(/^dcr-[A-Za-z0-9_-]{22}$/),
      client_secret: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      client_secret_expires_at: 0,
      client_id_issued_at: expect.any(Number),
      redirect_uris: REDIRECT_URIS,
      token_endpoint_auth_method: 'client_secret_basic',
      grant_types: ['authorization_code'],
      response_types: ['code'],
      application_type: 'web',
      client_name: 'Example RP',
      scope: 'openid profile',
      id_token_signed_response_alg: 'RS256',
      dpop_bound_access_tokens: false,
      // The mtls feature registers its default too (RFC 8705 §3.4).
      tls_client_certificate_bound_access_tokens: false,
      // So do the backchannel-logout and frontchannel-logout features (Back-Channel Logout 1.0 §2.2,
      // Front-Channel Logout 1.0 §2).
      backchannel_logout_session_required: false,
      frontchannel_logout_session_required: false,
    });
  });

  // OIDC Dynamic Client Registration 1.0 §2: application_type defaults to web,
  // and a web client using the implicit grant may register only https
  // redirect_uris, so the omitted type is checked against the loopback URI.
  it('should refuse a loopback redirect_uri for an implicit client that omits application_type', async () => {
    const response = await register({
      redirect_uris: ['http://127.0.0.1:8080/callback'],
      token_endpoint_auth_method: 'none',
      grant_types: ['implicit'],
      response_types: ['id_token'],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'a web client using the implicit grant must register https redirect_uris that do not use localhost',
    });
  });

  // OIDC Dynamic Client Registration 1.0 §2: the response types the provider answers (implicit-flow / hybrid-flow) are registrable.
  it('should register an implicit client for the response types this provider answers', async () => {
    const response = await register({
      redirect_uris: REDIRECT_URIS,
      token_endpoint_auth_method: 'none',
      grant_types: ['implicit'],
      response_types: ['token id_token'],
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ grant_types: ['implicit'], response_types: ['id_token token'] });
  });

  // UC-3 / UC-9: RFC 7591 §2 / §3.2.1, OIDC Dynamic Client Registration 1.0 §2.
  it('should register a jwks_uri and a request_object_signing_alg and return them in the response', async () => {
    const response = await register({
      redirect_uris: REDIRECT_URIS,
      jwks_uri: 'https://rp.example.com/jwks.json',
      request_object_signing_alg: 'ES256',
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      jwks_uri: 'https://rp.example.com/jwks.json',
      request_object_signing_alg: 'ES256',
    });
  });

  // UC-10 / UC-12
  it('should answer jwks with jwks_uri and an alg the provider does not accept with invalid_client_metadata', async () => {
    const both = await register({
      redirect_uris: REDIRECT_URIS,
      jwks: { keys: [{ kty: 'RSA', n: 'AQAB', e: 'AQAB' }] },
      jwks_uri: 'https://rp.example.com/jwks.json',
    });
    const pss = await register({ redirect_uris: REDIRECT_URIS, request_object_signing_alg: 'PS256' });

    expect(both.status).toBe(400);
    expect(await both.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'jwks and jwks_uri must not both be present',
    });
    expect(pss.status).toBe(400);
    expect(await pss.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'request_object_signing_alg must be one of RS256, RS384, RS512, ES256, ES384, ES512',
    });
  });

  it('should ignore jwks_uri once the config turns acceptJwksUri off', async () => {
    configure({ acceptJwksUri: false });

    const response = await register({ redirect_uris: REDIRECT_URIS, jwks_uri: 'https://rp.example.com/jwks.json' });

    expect(response.status).toBe(201);
    expect(Object.hasOwn((await response.json()) as object, 'jwks_uri')).toBe(false);
  });

  // UC-11 / UC-7: allowInsecureClientJwksUri decides the destinations a jwks_uri may name.
  it('should refuse a loopback http jwks_uri unless allowInsecureClientJwksUri is on', async () => {
    const metadata = { redirect_uris: REDIRECT_URIS, jwks_uri: 'http://127.0.0.1:3020/jwks.json' };
    const refused = await register(metadata);
    providerSettings.allowInsecureClientJwksUri = true;
    const accepted = await register(metadata);

    expect(refused.status).toBe(400);
    expect(((await refused.json()) as Record<string, unknown>)['error']).toBe('invalid_client_metadata');
    expect(accepted.status).toBe(201);
  });

  // The algs of request_object_signing_alg are those discovery advertises.
  it('should accept request_object_signing_alg none once unsigned Request Objects are accepted', async () => {
    const refused = await register({ redirect_uris: REDIRECT_URIS, request_object_signing_alg: 'none' });
    providerSettings.allowUnsignedRequestObject = true;
    const accepted = await register({ redirect_uris: REDIRECT_URIS, request_object_signing_alg: 'none' });

    expect(refused.status).toBe(400);
    expect(accepted.status).toBe(201);
    expect(((await accepted.json()) as Record<string, unknown>)['request_object_signing_alg']).toBe('none');
  });

  it('should bound the signed response algs to the algs of the provider signing keys', async () => {
    const accepted = await register({ redirect_uris: REDIRECT_URIS, id_token_signed_response_alg: 'RS256' });
    const refused = await register({ redirect_uris: REDIRECT_URIS, id_token_signed_response_alg: 'ES256' });

    expect(accepted.status).toBe(201);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'id_token_signed_response_alg must be one of RS256',
    });
  });

  // OIDC Dynamic Client Registration 1.0 §3 / RFC 6750 §3.1: once the config
  // sets verifyInitialAccessToken, a request without a Bearer token is refused
  // with a bare challenge, before the function is asked anything.
  it('should require a Bearer token once the config sets verifyInitialAccessToken', async () => {
    configure({ verifyInitialAccessToken: () => true });

    const missing = await register({ redirect_uris: REDIRECT_URIS });
    const otherScheme = await register({ redirect_uris: REDIRECT_URIS }, { Authorization: 'Basic dXNlcjpwYXNz' });

    expect([missing.status, missing.headers.get('WWW-Authenticate')]).toEqual([401, 'Bearer']);
    expect([otherScheme.status, otherScheme.headers.get('WWW-Authenticate')]).toEqual([401, 'Bearer']);
  });

  it('should let the verifyInitialAccessToken of the config decide who may register, from the Bearer token', async () => {
    const seen: string[] = [];
    configure({
      verifyInitialAccessToken: async (token) => {
        seen.push(token);
        return token === 'custom-ticket';
      },
    });

    const refused = await register({ redirect_uris: REDIRECT_URIS }, { Authorization: 'Bearer other' });
    const accepted = await register({ redirect_uris: REDIRECT_URIS }, { Authorization: 'Bearer custom-ticket' });

    expect([refused.status, refused.headers.get('WWW-Authenticate')]).toEqual([401, 'Bearer error="invalid_token"']);
    expect(accepted.status).toBe(201);
    expect(seen).toEqual(['other', 'custom-ticket']);
  });

  // RFC 7591 §3.1.1: a provider without a verifier does not support software
  // statements and ignores the member; the plain values register and nothing
  // is echoed as software_statement.
  it('should ignore a software_statement while the config sets no verifySoftwareStatement', async () => {
    const response = await register({
      redirect_uris: REDIRECT_URIS,
      client_name: 'Plain Name',
      software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig',
    });

    const body = (await response.json()) as Record<string, unknown>;
    expect(response.status).toBe(201);
    expect(body['client_name']).toBe('Plain Name');
    expect(Object.hasOwn(body, 'software_statement')).toBe(false);
  });

  // RFC 7591 §3.1.1 / §3.2.1: the metadata the verifier of the config returns
  // wins over the plain values, and the statement comes back unmodified.
  it('should apply the metadata the verifySoftwareStatement of the config returns and return the statement', async () => {
    const seen: string[] = [];
    configure({
      verifySoftwareStatement: (statement) => {
        seen.push(statement);
        return { metadata: { client_name: 'Published App', software_id: 'sw-1' } };
      },
    });

    const response = await register({
      redirect_uris: REDIRECT_URIS,
      client_name: 'Plain Name',
      software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig',
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      client_name: 'Published App',
      software_id: 'sw-1',
      software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig',
    });
    expect(seen).toEqual(['eyJhbGciOiJSUzI1NiJ9.e30.sig']);
  });

  // RFC 7591 §3.2.2: a verifier makes the statement required, and its rejection is the answer.
  it('should require a software_statement once the config sets verifySoftwareStatement, and answer the rejection of the verifier', async () => {
    configure({
      verifySoftwareStatement: () => {
        throw new ClientRegistrationError('unapproved_software_statement', 'publisher not approved');
      },
    });

    const missing = await register({ redirect_uris: REDIRECT_URIS });
    const rejected = await register({ redirect_uris: REDIRECT_URIS, software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig' });

    expect(missing.status).toBe(400);
    expect(await missing.json()).toEqual({ error: 'invalid_client_metadata', error_description: 'software_statement is required' });
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toEqual({ error: 'unapproved_software_statement', error_description: 'publisher not approved' });
  });

  it('should register and echo the custom metadata of the config, and ignore unknown metadata', async () => {
    configure({
      customClientMetadata: {
        tenant_id: (value) => {
          if (typeof value !== 'string') {
            throw new ClientRegistrationError('invalid_client_metadata', 'tenant_id must be a string');
          }
          return value;
        },
      },
    });

    const accepted = await register({ redirect_uris: REDIRECT_URIS, tenant_id: 'acme', unknown_field: 1 });
    const refused = await register({ redirect_uris: REDIRECT_URIS, tenant_id: 1 });

    const body = (await accepted.json()) as Record<string, unknown>;
    expect(accepted.status).toBe(201);
    expect(body['tenant_id']).toBe('acme');
    expect(Object.hasOwn(body, 'unknown_field')).toBe(false);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: 'invalid_client_metadata', error_description: 'tenant_id must be a string' });
  });

  // RFC 7591 §3.1: application/json only.
  it('should reject a body of another media type with invalid_client_metadata', async () => {
    const response = await register({ redirect_uris: REDIRECT_URIS }, { 'Content-Type': 'text/plain' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'registration requests must use application/json',
    });
  });

  // RFC 7591 §5: the inventory cap answers 429 with a fixed body.
  it('should answer 429 once the inventory reaches the cap', async () => {
    configure({ maxRegisteredClients: 0 });

    const response = await register({ redirect_uris: REDIRECT_URIS });

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'too_many_registrations', error_description: 'registration limit reached' });
  });

  // RFC 7591 §5: a request that declares a body above the limit is refused before the body is read.
  it('should answer a Content-Length above maxRegistrationBodyBytes with invalid_client_metadata before reading the body', async () => {
    configure({ maxRegistrationBodyBytes: 64 });
    const request = new Request(`${TEST_ISSUER}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '65' },
      body: JSON.stringify({ redirect_uris: REDIRECT_URIS }),
    });
    const text = vi.spyOn(request, 'text');

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'request body must not exceed the configured maximum size',
    });
    expect(text).not.toHaveBeenCalled();
  });

  // RFC 7591 §3.1: the body must be one JSON object.
  it('should answer a body that is not a JSON object with invalid_client_metadata', async () => {
    const response = await register(['https://rp.example.com/callback']);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_client_metadata', error_description: 'request body must be a JSON object' });
  });

  // provider.ts builds the dependencies, the signing keys among them, before any step runs.
  it('should answer 503 when the signing keys cannot be loaded, before checking the media type or the declared length and before reading the body', async () => {
    failToLoadSigningKeys();
    const request = new Request(`${TEST_ISSUER}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: REDIRECT_URIS }),
    });
    const text = vi.spyOn(request, 'text');

    const otherMediaType = await register({ redirect_uris: REDIRECT_URIS }, { 'Content-Type': 'text/plain' });
    const tooLong = await register(
      { redirect_uris: REDIRECT_URIS },
      { 'Content-Length': String(dynamicClientRegistrationConfig.maxRegistrationBodyBytes + 1) },
    );
    const json = await POST(request);

    expect(otherMediaType.status).toBe(503);
    expect(tooLong.status).toBe(503);
    expect(json.status).toBe(503);
    expect(await json.json()).toEqual({ error: 'server_error', error_description: 'Failed to load signing key' });
    expect(text).not.toHaveBeenCalled();
  });

  it('should answer an unexpected failure of the store with an uncacheable 500 server_error', async () => {
    vi.spyOn(dynamicClientStore, 'save').mockRejectedValue(new Error('the store is down'));

    const response = await register({ redirect_uris: REDIRECT_URIS });

    expect(response.status).toBe(500);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual({ error: 'server_error' });
  });

  // RFC 7591 §5: concurrent registrations may all pass the first count; the one that finds the cap
  // overshot after its save withdraws it.
  it('should withdraw the registration and answer 429 when the count after the save is above the cap', async () => {
    configure({ maxRegisteredClients: 1 });
    vi.spyOn(dynamicClientStore, 'count').mockResolvedValueOnce(0).mockResolvedValueOnce(2);
    const save = vi.spyOn(dynamicClientStore, 'save');
    const remove = vi.spyOn(dynamicClientStore, 'delete');

    const response = await register({ redirect_uris: REDIRECT_URIS });

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'too_many_registrations', error_description: 'registration limit reached' });
    expect(remove).toHaveBeenCalledWith(save.mock.calls[0]?.[0].clientId);
    expect(await dynamicClientStore.get(save.mock.calls[0]?.[0].clientId ?? '')).toBeUndefined();
  });
});

// RFC 8705 §2.1.2: the (feature: mtls) block registers the subject of a client of tls_client_auth.
describe('POST /register of a client of tls_client_auth', () => {
  const SUBJECT_NAMES = 'tls_client_auth_san_dns, tls_client_auth_san_uri, tls_client_auth_san_ip, tls_client_auth_san_email';

  /** Let the registration settings accept tls_client_auth, as a project that uses the method adds it. */
  function acceptTlsClientAuth(): void {
    configure({ tokenEndpointAuthMethods: [...defaults.tokenEndpointAuthMethods, 'tls_client_auth'] });
  }

  it('should register the one subject, keep it with the stored client and return it, without a client_secret', async () => {
    acceptTlsClientAuth();

    const response = await register({
      redirect_uris: REDIRECT_URIS,
      token_endpoint_auth_method: 'tls_client_auth',
      tls_client_auth_san_dns: 'client.example.com',
    });
    const body = (await response.json()) as Record<string, unknown>;
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(response.status).toBe(201);
    expect([body['token_endpoint_auth_method'], body['tls_client_auth_san_dns'], body['client_secret']]).toEqual([
      'tls_client_auth',
      'client.example.com',
      undefined,
    ]);
    expect(stored?.registrationMetadata).toMatchObject({ tls_client_auth_san_dns: 'client.example.com' });
  });

  // RFC 8705 §2.1.2: "MUST use exactly one of the below metadata parameters".
  it.each([
    ['no subject', {}],
    ['two subjects', { tls_client_auth_san_dns: 'client.example.com', tls_client_auth_san_ip: '192.0.2.10' }],
  ])('should refuse a registration with %s', async (_name, members) => {
    acceptTlsClientAuth();

    const response = await register({ redirect_uris: REDIRECT_URIS, token_endpoint_auth_method: 'tls_client_auth', ...members });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: `A client of tls_client_auth must register exactly one of ${SUBJECT_NAMES}`,
    });
  });

  // The subject distinguished name is not compared, so a client registered with it could not authenticate.
  it('should refuse a registration with tls_client_auth_subject_dn', async () => {
    acceptTlsClientAuth();

    const response = await register({
      redirect_uris: REDIRECT_URIS,
      token_endpoint_auth_method: 'tls_client_auth',
      tls_client_auth_subject_dn: 'CN=client.example.com,O=Example Inc.,C=JP',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: `tls_client_auth_subject_dn is not supported: register one of ${SUBJECT_NAMES}`,
    });
  });

  it('should refuse tls_client_auth while the registration settings do not name it', async () => {
    const response = await register({
      redirect_uris: REDIRECT_URIS,
      token_endpoint_auth_method: 'tls_client_auth',
      tls_client_auth_san_dns: 'client.example.com',
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe('invalid_client_metadata');
  });
});

// RP-Initiated Logout 1.0 §3.1: the (feature: rp-initiated-logout) block registers post_logout_redirect_uris.
describe('POST /register of a client with post_logout_redirect_uris', () => {
  it('should register post_logout_redirect_uris, keep it with the stored client and return it', async () => {
    const response = await register({ redirect_uris: REDIRECT_URIS, post_logout_redirect_uris: ['https://rp.example.com/bye'] });
    const body = (await response.json()) as Record<string, unknown>;
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(response.status).toBe(201);
    expect(body['post_logout_redirect_uris']).toEqual(['https://rp.example.com/bye']);
    expect(stored?.registrationMetadata).toMatchObject({ post_logout_redirect_uris: ['https://rp.example.com/bye'] });
  });

  // RFC 7591 §3.2.2: invalid_client_metadata for a value that is not an array of absolute URIs without a fragment.
  it.each([
    ['a relative URI', ['/bye']],
    ['a URI with a fragment', ['https://rp.example.com/bye#done']],
    ['a string', 'https://rp.example.com/bye'],
  ])('should refuse post_logout_redirect_uris with %s', async (_name, value) => {
    const response = await register({ redirect_uris: REDIRECT_URIS, post_logout_redirect_uris: value });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description:
        'post_logout_redirect_uris must be an array of absolute URIs without a fragment that use neither a dangerous scheme nor non-loopback http',
    });
  });
});

// Back-Channel Logout 1.0 §2.2: the (feature: backchannel-logout) block registers backchannel_logout_uri and
// backchannel_logout_session_required.
describe('POST /register of a client with a backchannel_logout_uri', () => {
  it('should register backchannel_logout_uri and backchannel_logout_session_required, keep them with the stored client and return them', async () => {
    const response = await register({
      redirect_uris: REDIRECT_URIS,
      backchannel_logout_uri: 'https://rp.example.com/backchannel_logout',
      backchannel_logout_session_required: true,
    });
    const body = (await response.json()) as Record<string, unknown>;
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      backchannel_logout_uri: 'https://rp.example.com/backchannel_logout',
      backchannel_logout_session_required: true,
    });
    expect(stored?.registrationMetadata).toMatchObject({ backchannel_logout_uri: 'https://rp.example.com/backchannel_logout' });
  });

  // Back-Channel Logout 1.0 §2.2: an absolute URI without a fragment that uses https, or http for a confidential
  // client only. RFC 7591 §3.2.2: invalid_client_metadata.
  it.each([
    ['a relative URI', '/backchannel_logout', 'client_secret_basic'],
    ['a URI with a fragment', 'https://rp.example.com/backchannel_logout#frag', 'client_secret_basic'],
    ['a URI of a scheme other than https and http', 'ftp://rp.example.com/backchannel_logout', 'client_secret_basic'],
    ['an http URI of a public client', 'http://rp.example.com/backchannel_logout', 'none'],
  ])('should refuse a backchannel_logout_uri that is %s', async (_name, value, method) => {
    const response = await register({ redirect_uris: REDIRECT_URIS, token_endpoint_auth_method: method, backchannel_logout_uri: value });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'backchannel_logout_uri must be an absolute URI without a fragment that uses https, or http for a confidential client',
    });
  });

  // The rule of the target the OP sends to (https of a public host) is applied when it sends, not when it registers.
  it.each([
    ['an http URI of a confidential client', 'http://rp.example.com/backchannel_logout'],
    ['an https URI of a private address', 'https://192.168.1.10/backchannel_logout'],
  ])('should register %s, leaving the rule of the target to the delivery', async (_name, value) => {
    const response = await register({ redirect_uris: REDIRECT_URIS, token_endpoint_auth_method: 'client_secret_basic', backchannel_logout_uri: value });

    expect(response.status).toBe(201);
    expect(((await response.json()) as Record<string, unknown>)['backchannel_logout_uri']).toBe(value);
  });

  it('should refuse a backchannel_logout_session_required that is not a boolean', async () => {
    const response = await register({ redirect_uris: REDIRECT_URIS, backchannel_logout_session_required: 'true' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'backchannel_logout_session_required must be a boolean',
    });
  });
});

// Front-Channel Logout 1.0 §2: the (feature: frontchannel-logout) block registers frontchannel_logout_uri and
// frontchannel_logout_session_required.
describe('POST /register of a client with a frontchannel_logout_uri', () => {
  it('should register frontchannel_logout_uri and frontchannel_logout_session_required, keep them with the stored client and return them', async () => {
    const response = await register({
      redirect_uris: REDIRECT_URIS,
      frontchannel_logout_uri: 'https://rp.example.com/frontchannel_logout?tenant=a',
      frontchannel_logout_session_required: true,
    });
    const body = (await response.json()) as Record<string, unknown>;
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      frontchannel_logout_uri: 'https://rp.example.com/frontchannel_logout?tenant=a',
      frontchannel_logout_session_required: true,
    });
    expect(stored?.registrationMetadata).toMatchObject({ frontchannel_logout_uri: 'https://rp.example.com/frontchannel_logout?tenant=a' });
  });

  // Front-Channel Logout 1.0 §2: an absolute URI without a fragment on the scheme, host and port of a redirect URI,
  // using https, or http for a confidential client only. RFC 7591 §3.2.2: invalid_client_metadata.
  it.each([
    ['a relative URI', '/frontchannel_logout', 'client_secret_basic'],
    ['a URI with a fragment', 'https://rp.example.com/frontchannel_logout#frag', 'client_secret_basic'],
    ['a URI on another host', 'https://attacker.example.com/frontchannel_logout', 'client_secret_basic'],
    ['a URI on another port', 'https://rp.example.com:8443/frontchannel_logout', 'client_secret_basic'],
    ['an http URI of a client of https redirect_uris', 'http://rp.example.com/frontchannel_logout', 'client_secret_basic'],
  ])('should refuse a frontchannel_logout_uri that is %s', async (_name, value, method) => {
    const response = await register({ redirect_uris: REDIRECT_URIS, token_endpoint_auth_method: method, frontchannel_logout_uri: value });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description:
        'frontchannel_logout_uri must be an absolute URI without a fragment on the scheme, host and port of a redirect_uri, using https, or http for a confidential client',
    });
  });

  // Front-Channel Logout 1.0 §2: http only for a confidential client, on the origin of an http (loopback) redirect URI.
  it('should register an http URI on the origin of an http loopback redirect_uri for a confidential client only', async () => {
    const loopback = { redirect_uris: ['http://127.0.0.1:3001/callback'], frontchannel_logout_uri: 'http://127.0.0.1:3001/frontchannel_logout' };

    const confidential = await register({ ...loopback, token_endpoint_auth_method: 'client_secret_basic' });
    const publicClient = await register({ ...loopback, token_endpoint_auth_method: 'none' });

    expect(confidential.status).toBe(201);
    expect(((await confidential.json()) as Record<string, unknown>)['frontchannel_logout_uri']).toBe('http://127.0.0.1:3001/frontchannel_logout');
    expect(publicClient.status).toBe(400);
  });

  it('should refuse a frontchannel_logout_session_required that is not a boolean', async () => {
    const response = await register({ redirect_uris: REDIRECT_URIS, frontchannel_logout_session_required: 'true' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'frontchannel_logout_session_required must be a boolean',
    });
  });
});
