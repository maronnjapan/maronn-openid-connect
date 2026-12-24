import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, TEST_ISSUER } from '../../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import type { OidcProviderOptions } from '../../../app.js';
import type { ProviderConfig } from '../../../config.js';
import { createClientKeyResolver, createClientResolver } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { dynamicClientStore } from '../../dynamic-client-registration/store.js';
import { registerBackchannelLogoutMetadata } from './validate-backchannel-logout-metadata.js';

// The dynamically registered clients live in one store for the whole process
// (features/dynamic-client-registration/store.ts): every test reads the
// client of the client_id its registration was issued.

const REDIRECT_URI = 'https://rp.example.com/callback';
const LOGOUT_URI = 'https://rp.example.com/backchannel_logout';
const NOT_REGISTRABLE_URI = {
  error: 'invalid_client_metadata',
  error_description: 'backchannel_logout_uri must be an absolute URI without a fragment that uses https, or http for a confidential client',
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** The provider on a database of its own, with every feature, as an application mounts it. */
async function providerApp(options: Partial<Omit<OidcProviderOptions, 'config'>> = {}, config: Partial<ProviderConfig> = {}) {
  const db = createEmptyDatabase();
  return createTestApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: createProviderStores(db),
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    ...options,
    config: { issuer: TEST_ISSUER, ...config },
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

describe('registerBackchannelLogoutMetadata', () => {
  // Back-Channel Logout 1.0 §2.2 / RFC 7591 §3.2.1: the registered values are stored with the client and returned.
  it('should register backchannel_logout_uri and backchannel_logout_session_required, keep them with the stored client and return them', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(
      await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: LOGOUT_URI, backchannel_logout_session_required: true }),
    );
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body).toMatchObject({ backchannel_logout_uri: LOGOUT_URI, backchannel_logout_session_required: true });
    expect(stored?.registrationMetadata).toMatchObject({ backchannel_logout_uri: LOGOUT_URI, backchannel_logout_session_required: true });
  });

  // Back-Channel Logout 1.0 §2.2: backchannel_logout_session_required defaults to false; no URI is registered when omitted.
  it('should register backchannel_logout_session_required false and no backchannel_logout_uri when the request omits both', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI] }));
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body['backchannel_logout_session_required']).toBe(false);
    expect(body).not.toHaveProperty('backchannel_logout_uri');
    expect(stored?.registrationMetadata).not.toHaveProperty('backchannel_logout_uri');
  });

  // Back-Channel Logout 1.0 §2.2: an absolute URI without a fragment, which should use https.
  // RFC 7591 §3.2.2: invalid_client_metadata.
  it.each([
    ['a number', 1],
    ['null', null],
    ['an empty string', ''],
    ['a relative URI', '/backchannel_logout'],
    ['a URI with a fragment', `${LOGOUT_URI}#frag`],
    ['a URI with an empty fragment', `${LOGOUT_URI}#`],
    ['a URI of a scheme other than https and http', 'ftp://rp.example.com/backchannel_logout'],
    ['a javascript URI', 'javascript:alert(1)'],
  ])('should refuse a backchannel_logout_uri that is %s with an uncacheable 400 invalid_client_metadata, and store nothing', async (_name, value) => {
    const app = await providerApp();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: value });

    expect(response.status).toBe(400);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual(NOT_REGISTRABLE_URI);
    expect(save).not.toHaveBeenCalled();
  });

  // Back-Channel Logout 1.0 §2.2: http only for a confidential client. Whether the OP sends to it is decided when it
  // sends (isAllowedBackchannelLogoutUri() of delivery), so the registration does not depend on allowInsecureClientJwksUri.
  it.each([
    ['off', false],
    ['on', true],
  ])('should register an http URI for a confidential client while allowInsecureClientJwksUri is %s', async (_name, allowInsecureClientJwksUri) => {
    const app = await providerApp({}, { allowInsecureClientJwksUri });

    const [status, body] = await answerOf(
      await register(app, {
        redirect_uris: [REDIRECT_URI],
        token_endpoint_auth_method: 'client_secret_basic',
        backchannel_logout_uri: 'http://localhost:3001/backchannel_logout',
      }),
    );

    expect(status).toBe(201);
    expect(body['backchannel_logout_uri']).toBe('http://localhost:3001/backchannel_logout');
  });

  // Back-Channel Logout 1.0 §2.2: a public client (token_endpoint_auth_method none) is outside the condition of http.
  it.each([
    ['off', false],
    ['on', true],
  ])('should refuse an http URI for a public client while allowInsecureClientJwksUri is %s, and register an https URI for it', async (_name, allowInsecureClientJwksUri) => {
    const app = await providerApp({}, { allowInsecureClientJwksUri });
    const publicClient = { redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: 'none' };

    const refused = await register(app, { ...publicClient, backchannel_logout_uri: 'http://localhost:3001/backchannel_logout' });
    const [status, body] = await answerOf(await register(app, { ...publicClient, backchannel_logout_uri: LOGOUT_URI }));

    expect(await answerOf(refused)).toEqual([400, NOT_REGISTRABLE_URI]);
    expect(status).toBe(201);
    expect(body).toMatchObject({ token_endpoint_auth_method: 'none', backchannel_logout_uri: LOGOUT_URI });
  });

  // The rule of the target the OP sends to (https of a public host, without userinfo) is applied when it sends, not here.
  it.each([
    ['localhost', 'https://localhost/backchannel_logout'],
    ['a private address', 'https://10.0.0.8/backchannel_logout'],
    ['a URI with userinfo', 'https://user:pass@rp.example.com/backchannel_logout'],
  ])('should register an https URI of %s, leaving the rule of the target to the delivery', async (_name, value) => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: value }));

    expect(status).toBe(201);
    expect(body['backchannel_logout_uri']).toBe(value);
  });

  // Back-Channel Logout 1.0 §2.2: backchannel_logout_session_required is a boolean.
  it.each([
    ['a string', 'true'],
    ['a number', 1],
    ['null', null],
  ])('should refuse a backchannel_logout_session_required that is %s', async (_name, value) => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_session_required: value });

    expect(await answerOf(response)).toEqual([
      400,
      { error: 'invalid_client_metadata', error_description: 'backchannel_logout_session_required must be a boolean' },
    ]);
  });

  // The block runs after the post_logout_redirect_uris block: an invalid value there is the answer.
  it('should answer an invalid post_logout_redirect_uris first', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], post_logout_redirect_uris: ['/bye'], backchannel_logout_uri: '/bc' });

    expect(((await response.json()) as { error_description: string }).error_description).toMatch(/^post_logout_redirect_uris /);
  });

  // The block runs before the client is stored: a full inventory does not hide an invalid value (RFC 7591 §5 answers 429).
  it('should refuse an invalid backchannel_logout_uri before it checks the inventory cap', async () => {
    const app = await providerApp({ dynamicClientRegistration: { maxRegisteredClients: 0 } });

    const refused = await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: '/bc' });
    const full = await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: LOGOUT_URI });

    expect(await answerOf(refused)).toEqual([400, NOT_REGISTRABLE_URI]);
    expect(full.status).toBe(429);
  });

  // RFC 7591 §3.1.1: the metadata of a verified software statement wins over the plain values.
  it('should register the value of the software statement over the plain value', async () => {
    const app = await providerApp({
      dynamicClientRegistration: { verifySoftwareStatement: () => ({ metadata: { backchannel_logout_uri: LOGOUT_URI } }) },
    });

    const [status, body] = await answerOf(
      await register(app, {
        redirect_uris: [REDIRECT_URI],
        backchannel_logout_uri: 'https://attacker.example.com/bc',
        software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig',
      }),
    );

    expect(status).toBe(201);
    expect(body['backchannel_logout_uri']).toBe(LOGOUT_URI);
  });

  // The step returns the description of the refusal and the handler answers with it, so the CORS middleware's headers stay on it.
  it('should keep the CORS headers on a refused backchannel_logout_uri', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: '/bc' }, { Origin: 'https://rp.example.com' });

    expect(response.status).toBe(400);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  // A customClientMetadata validator of the same name decides the value the block checks.
  it('should check the value a customClientMetadata validator registered in place of the value of the request', () => {
    const client = {
      clientId: 'dcr-1',
      clientType: 'confidential' as const,
      metadata: { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: LOGOUT_URI },
    };

    const registration = registerBackchannelLogoutMetadata({ backchannel_logout_uri: '/ignored' }, client);

    expect(registration.backchannelLogoutClient?.metadata['backchannel_logout_uri']).toBe(LOGOUT_URI);
  });

  it('should return a new client with the values among its metadata, and leave the client and the metadata it is given unchanged', () => {
    const metadata = { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: LOGOUT_URI };
    const client = { clientId: 'dcr-1', clientType: 'public' as const, metadata: { redirect_uris: [REDIRECT_URI] } };

    const registration = registerBackchannelLogoutMetadata(metadata, client);

    expect(registration).toEqual({
      backchannelLogoutClient: {
        clientId: 'dcr-1',
        clientType: 'public',
        metadata: { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: LOGOUT_URI, backchannel_logout_session_required: false },
      },
    });
    expect(client).toEqual({ clientId: 'dcr-1', clientType: 'public', metadata: { redirect_uris: [REDIRECT_URI] } });
    expect(metadata).toEqual({ redirect_uris: [REDIRECT_URI], backchannel_logout_uri: LOGOUT_URI });
  });
});
