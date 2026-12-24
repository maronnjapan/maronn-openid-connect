import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, TEST_ISSUER } from '../../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import type { OidcProviderOptions } from '../../../app.js';
import { createClientKeyResolver, createClientResolver } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { dynamicClientStore } from '../../dynamic-client-registration/store.js';
import { registerFrontchannelLogoutMetadata } from './validate-frontchannel-logout-metadata.js';

// The dynamically registered clients live in one store for the whole process
// (features/dynamic-client-registration/store.ts): every test reads the
// client of the client_id its registration was issued.

const REDIRECT_URI = 'https://rp.example.com/callback';
const LOGOUT_URI = 'https://rp.example.com/frontchannel_logout?tenant=a';
const NOT_REGISTRABLE_URI = {
  error: 'invalid_client_metadata',
  error_description:
    'frontchannel_logout_uri must be an absolute URI without a fragment on the scheme, host and port of a redirect_uri, using https, or http for a confidential client',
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

describe('registerFrontchannelLogoutMetadata', () => {
  // Front-Channel Logout 1.0 §2 / RFC 7591 §3.2.1: the registered values are stored with the client and returned.
  it('should register frontchannel_logout_uri and frontchannel_logout_session_required, keep them with the stored client and return them', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(
      await register(app, { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: LOGOUT_URI, frontchannel_logout_session_required: true }),
    );
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body).toMatchObject({ frontchannel_logout_uri: LOGOUT_URI, frontchannel_logout_session_required: true });
    expect(stored?.registrationMetadata).toMatchObject({ frontchannel_logout_uri: LOGOUT_URI, frontchannel_logout_session_required: true });
  });

  // Front-Channel Logout 1.0 §2: frontchannel_logout_session_required defaults to false; no URI is registered when omitted.
  it('should register frontchannel_logout_session_required false and no frontchannel_logout_uri when the request omits both', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI] }));
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body['frontchannel_logout_session_required']).toBe(false);
    expect(body).not.toHaveProperty('frontchannel_logout_uri');
    expect(stored?.registrationMetadata).not.toHaveProperty('frontchannel_logout_uri');
  });

  // Front-Channel Logout 1.0 §2: the domain, port and scheme MUST be those of a registered redirect URI.
  it('should register a URI on the origin of any of the redirect_uris', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(
      await register(app, {
        redirect_uris: [REDIRECT_URI, 'https://other.example.com:8443/callback'],
        frontchannel_logout_uri: 'https://other.example.com:8443/logout',
      }),
    );

    expect(status).toBe(201);
    expect(body['frontchannel_logout_uri']).toBe('https://other.example.com:8443/logout');
  });

  // Front-Channel Logout 1.0 §2: an absolute URI without a fragment on the origin of a redirect URI, which should use
  // https. RFC 7591 §3.2.2: invalid_client_metadata.
  it.each([
    ['a number', 1],
    ['null', null],
    ['an empty string', ''],
    ['a relative URI', '/frontchannel_logout'],
    ['a URI with a fragment', 'https://rp.example.com/frontchannel_logout#frag'],
    ['a URI with an empty fragment', 'https://rp.example.com/frontchannel_logout#'],
    ['a URI on another host', 'https://attacker.example.com/frontchannel_logout'],
    ['a URI on another port', 'https://rp.example.com:8443/frontchannel_logout'],
    ['a URI on another scheme of the same host', 'http://rp.example.com/frontchannel_logout'],
    ['a javascript URI', 'javascript:alert(1)'],
  ])('should refuse a frontchannel_logout_uri that is %s with an uncacheable 400 invalid_client_metadata, and store nothing', async (_name, value) => {
    const app = await providerApp();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(app, { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: value });

    expect(response.status).toBe(400);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual(NOT_REGISTRABLE_URI);
    expect(save).not.toHaveBeenCalled();
  });

  // Front-Channel Logout 1.0 §2: http only for a confidential client. POST /register takes an http redirect_uri of a
  // loopback host only, so the http URI of a confidential client is on a loopback host.
  it('should register an http URI on the origin of an http loopback redirect_uri for a confidential client, and refuse it for a public client', async () => {
    const app = await providerApp();
    const loopback = { redirect_uris: ['http://127.0.0.1:3001/callback'], frontchannel_logout_uri: 'http://127.0.0.1:3001/frontchannel_logout' };

    const [status, body] = await answerOf(await register(app, { ...loopback, token_endpoint_auth_method: 'client_secret_basic' }));
    const refused = await register(app, { ...loopback, token_endpoint_auth_method: 'none' });

    expect(status).toBe(201);
    expect(body['frontchannel_logout_uri']).toBe('http://127.0.0.1:3001/frontchannel_logout');
    expect(await answerOf(refused)).toEqual([400, NOT_REGISTRABLE_URI]);
  });

  // Front-Channel Logout 1.0 §2: frontchannel_logout_session_required is a boolean.
  it.each([
    ['a string', 'true'],
    ['a number', 1],
    ['null', null],
  ])('should refuse a frontchannel_logout_session_required that is %s', async (_name, value) => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], frontchannel_logout_session_required: value });

    expect(await answerOf(response)).toEqual([
      400,
      { error: 'invalid_client_metadata', error_description: 'frontchannel_logout_session_required must be a boolean' },
    ]);
  });

  // The block runs after the backchannel-logout block: an invalid value there is the answer.
  it('should answer an invalid backchannel_logout_uri first', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], backchannel_logout_uri: '/bc', frontchannel_logout_uri: '/fc' });

    expect(((await response.json()) as { error_description: string }).error_description).toMatch(/^backchannel_logout_uri /);
  });

  // The block runs before the client is stored: a full inventory does not hide an invalid value (RFC 7591 §5 answers 429).
  it('should refuse an invalid frontchannel_logout_uri before it checks the inventory cap', async () => {
    const app = await providerApp({ dynamicClientRegistration: { maxRegisteredClients: 0 } });

    const refused = await register(app, { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: '/fc' });
    const full = await register(app, { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: LOGOUT_URI });

    expect(await answerOf(refused)).toEqual([400, NOT_REGISTRABLE_URI]);
    expect(full.status).toBe(429);
  });

  // RFC 7591 §3.1.1: the metadata of a verified software statement wins over the plain values.
  it('should register the value of the software statement over the plain value', async () => {
    const app = await providerApp({
      dynamicClientRegistration: { verifySoftwareStatement: () => ({ metadata: { frontchannel_logout_uri: LOGOUT_URI } }) },
    });

    const [status, body] = await answerOf(
      await register(app, {
        redirect_uris: [REDIRECT_URI],
        frontchannel_logout_uri: 'https://rp.example.com/other',
        software_statement: 'eyJhbGciOiJSUzI1NiJ9.e30.sig',
      }),
    );

    expect(status).toBe(201);
    expect(body['frontchannel_logout_uri']).toBe(LOGOUT_URI);
  });

  // The step returns the description of the refusal and the handler answers with it, so the CORS middleware's headers stay on it.
  it('should keep the CORS headers on a refused frontchannel_logout_uri', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: '/fc' }, { Origin: 'https://rp.example.com' });

    expect(response.status).toBe(400);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  // A customClientMetadata validator of the same name decides the value the block checks.
  it('should check the value a customClientMetadata validator registered in place of the value of the request', () => {
    const client = {
      clientId: 'dcr-1',
      clientType: 'confidential' as const,
      redirectUris: [REDIRECT_URI],
      metadata: { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: LOGOUT_URI },
    };

    const registration = registerFrontchannelLogoutMetadata({ frontchannel_logout_uri: '/ignored' }, client);

    expect(registration.frontchannelLogoutClient?.metadata['frontchannel_logout_uri']).toBe(LOGOUT_URI);
  });

  it('should return a new client with the values among its metadata, and leave the client and the metadata it is given unchanged', () => {
    const metadata = { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: LOGOUT_URI };
    const client = { clientId: 'dcr-1', clientType: 'public' as const, redirectUris: [REDIRECT_URI], metadata: { redirect_uris: [REDIRECT_URI] } };

    const registration = registerFrontchannelLogoutMetadata(metadata, client);

    expect(registration).toEqual({
      frontchannelLogoutClient: {
        clientId: 'dcr-1',
        clientType: 'public',
        redirectUris: [REDIRECT_URI],
        metadata: { redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: LOGOUT_URI, frontchannel_logout_session_required: false },
      },
    });
    expect(client).toEqual({ clientId: 'dcr-1', clientType: 'public', redirectUris: [REDIRECT_URI], metadata: { redirect_uris: [REDIRECT_URI] } });
    expect(metadata).toEqual({ redirect_uris: [REDIRECT_URI], frontchannel_logout_uri: LOGOUT_URI });
  });
});
