import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, TEST_ISSUER } from '../../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import type { OidcProviderOptions } from '../../../app.js';
import { createClientKeyResolver, createClientResolver } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { dynamicClientStore } from '../../dynamic-client-registration/store.js';
import { registerPostLogoutRedirectUris } from './validate-post-logout-redirect-uris.js';

// The dynamically registered clients live in one store for the whole process
// (features/dynamic-client-registration/store.ts): every test reads the
// client of the client_id its registration was issued.

const REDIRECT_URI = 'https://rp.example.com/callback';
const POST_LOGOUT_REDIRECT_URI = 'https://rp.example.com/bye';
/** The metadata the earlier blocks register for a request of REDIRECT_URI alone, with their defaults. */
const REGISTERED_DEFAULTS = {
  redirect_uris: [REDIRECT_URI],
  token_endpoint_auth_method: 'client_secret_basic',
  grant_types: ['authorization_code'],
  response_types: ['code'],
  application_type: 'web',
  id_token_signed_response_alg: 'RS256',
  dpop_bound_access_tokens: false,
  tls_client_certificate_bound_access_tokens: false,
  // The blocks of the backchannel-logout and frontchannel-logout features after this one register their defaults
  // (Back-Channel Logout 1.0 §2.2, Front-Channel Logout 1.0 §2).
  backchannel_logout_session_required: false,
  frontchannel_logout_session_required: false,
};
const NOT_REGISTRABLE = {
  error: 'invalid_client_metadata',
  error_description:
    'post_logout_redirect_uris must be an array of absolute URIs without a fragment that use neither a dangerous scheme nor non-loopback http',
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** The provider on a database of its own, with every feature, as an application mounts it. */
async function providerApp(options: Partial<Omit<OidcProviderOptions, 'config'>> = {}) {
  const db = createEmptyDatabase();
  return createTestApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: createProviderStores(db),
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    ...options,
    config: { issuer: TEST_ISSUER },
  });
}

/** POST /register with the metadata as JSON. */
function register(app: Awaited<ReturnType<typeof providerApp>>, metadata: Record<string, unknown>, headers: Record<string, string> = {}) {
  return app.request(`${TEST_ISSUER}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(metadata),
  });
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, Record<string, unknown>]> {
  return [response.status, (await response.json()) as Record<string, unknown>];
}

describe('registerPostLogoutRedirectUris', () => {
  // RP-Initiated Logout 1.0 §3.1 / RFC 7591 §3.2.1: the registered value is stored with the client and returned.
  it('should register post_logout_redirect_uris, keep it with the stored client and return it in the 201 response', async () => {
    const app = await providerApp();
    const uris = [POST_LOGOUT_REDIRECT_URI, 'http://127.0.0.1:8080/bye?from=op'];

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: uris }));
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body['post_logout_redirect_uris']).toEqual(uris);
    expect(stored?.registrationMetadata).toEqual({ ...REGISTERED_DEFAULTS, post_logout_redirect_uris: uris });
  });

  // RP-Initiated Logout 1.0 §3.1 sets no default: an omitted value is neither registered nor returned.
  it('should register nothing and return no post_logout_redirect_uris when the request omits it', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI] }));
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body).not.toHaveProperty('post_logout_redirect_uris');
    expect(stored?.registrationMetadata).toEqual(REGISTERED_DEFAULTS);
  });

  // An empty array lists no URI: no logout of the client is redirected, as when it is omitted.
  it('should register an empty post_logout_redirect_uris', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: [] }));

    expect(status).toBe(201);
    expect(body['post_logout_redirect_uris']).toEqual([]);
  });

  // RP-Initiated Logout 1.0 §3.1: absolute URIs; the rules of redirect_uris (no fragment, no dangerous scheme,
  // http only on loopback) keep the browser from being sent where a redirect URI may not go.
  // RFC 7591 §3.2.2: invalid_client_metadata for an invalid value.
  it.each([
    ['a string', POST_LOGOUT_REDIRECT_URI],
    ['an array with a number', [POST_LOGOUT_REDIRECT_URI, 1]],
    ['an array with a relative URI', ['/bye']],
    ['an array with a URI with a fragment', [`${POST_LOGOUT_REDIRECT_URI}#done`]],
    ['an array with a javascript: URI', ['javascript:alert(1)']],
    ['an array with an http URI of a host that is not loopback', ['http://rp.example.com/bye']],
    ['null', null],
  ])('should refuse post_logout_redirect_uris that is %s with an uncacheable 400 invalid_client_metadata, and store nothing', async (_name, value) => {
    const app = await providerApp();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: value });

    expect(response.status).toBe(400);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual(NOT_REGISTRABLE);
    expect(save).not.toHaveBeenCalled();
  });

  // The block runs after the metadata is validated: an invalid redirect_uris is the answer.
  it('should answer the other metadata errors first', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [], post_logout_redirect_uris: 'https://rp.example.com/bye' });

    expect(await answerOf(response)).toEqual([
      400,
      { error: 'invalid_redirect_uri', error_description: 'redirect_uris must be a non-empty array of strings' },
    ]);
  });

  // The block runs before the client is stored: a full inventory does not hide an invalid value (RFC 7591 §5 answers 429).
  it('should refuse an invalid post_logout_redirect_uris before it checks the inventory cap', async () => {
    const app = await providerApp({ dynamicClientRegistration: { maxRegisteredClients: 0 } });

    const refused = await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: ['/bye'] });
    const full = await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI] });

    expect(await answerOf(refused)).toEqual([400, NOT_REGISTRABLE]);
    expect(full.status).toBe(429);
  });

  // RFC 7591 §3.1.1: the metadata of a verified software statement wins over the plain values.
  it('should register the value of the software statement over the plain value', async () => {
    const app = await providerApp({
      dynamicClientRegistration: {
        verifySoftwareStatement: () => ({ metadata: { post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI] } }),
      },
    });

    const [status, body] = await answerOf(
      await register(app, {
        redirect_uris: [REDIRECT_URI],
        post_logout_redirect_uris: ['https://attacker.example.com/bye'],
        software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig',
      }),
    );

    expect(status).toBe(201);
    expect(body['post_logout_redirect_uris']).toEqual([POST_LOGOUT_REDIRECT_URI]);
  });

  // A customClientMetadata validator of the same name decides the value the block checks.
  it('should check the value a customClientMetadata validator registered in place of the value of the request', async () => {
    const forcing = await providerApp({
      dynamicClientRegistration: { customClientMetadata: { post_logout_redirect_uris: () => [POST_LOGOUT_REDIRECT_URI] } },
    });
    const stringifying = await providerApp({
      dynamicClientRegistration: { customClientMetadata: { post_logout_redirect_uris: (value) => String(value) } },
    });

    const [status, body] = await answerOf(await register(forcing, { redirect_uris: [REDIRECT_URI] }));
    const refused = await register(stringifying, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI] });

    expect(status).toBe(201);
    expect(body['post_logout_redirect_uris']).toEqual([POST_LOGOUT_REDIRECT_URI]);
    expect(await answerOf(refused)).toEqual([400, NOT_REGISTRABLE]);
  });

  // The step returns the description of the refusal and the handler answers with it, so the CORS middleware's headers stay on it.
  it('should keep the CORS headers on a refused post_logout_redirect_uris', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: ['/bye'] }, { Origin: 'https://rp.example.com' });

    expect(response.status).toBe(400);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('should return a new client with the value among its metadata, and leave the client and the metadata it is given unchanged', () => {
    const metadata = { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI] };
    const client = { clientId: 'dcr-1', metadata: { redirect_uris: [REDIRECT_URI] } };

    const registration = registerPostLogoutRedirectUris(metadata, client);

    expect(registration).toEqual({
      postLogoutClient: {
        clientId: 'dcr-1',
        metadata: { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI] },
      },
    });
    expect(client).toEqual({ clientId: 'dcr-1', metadata: { redirect_uris: [REDIRECT_URI] } });
    expect(metadata).toEqual({ redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: [POST_LOGOUT_REDIRECT_URI] });
  });
});
