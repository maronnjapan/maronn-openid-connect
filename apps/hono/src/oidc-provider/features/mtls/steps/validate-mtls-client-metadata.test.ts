import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import { createApp } from '../../../app.js';
import { createClientKeyResolver, createClientResolver } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { dynamicClientStore } from '../../dynamic-client-registration/store.js';
import { registerMtlsClientMetadata } from './validate-mtls-client-metadata.js';

// The dynamically registered clients live in one store for the whole process
// (features/dynamic-client-registration/store.ts): every test reads the
// client of the client_id its registration was issued.

const REDIRECT_URI = 'https://rp.example.com/callback';
const NOT_A_BOOLEAN = {
  error: 'invalid_client_metadata',
  error_description: 'tls_client_certificate_bound_access_tokens must be a boolean',
};
const BOTH_BINDINGS = {
  error: 'invalid_client_metadata',
  error_description: 'tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens must not both be true',
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** The provider on a database of its own, with every feature, as an application mounts it. */
async function providerApp() {
  const db = createEmptyDatabase();
  return createApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: createProviderStores(db),
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    config: { issuer: TEST_ISSUER },
  });
}

/** POST /register with the metadata as JSON. */
function register(app: Awaited<ReturnType<typeof providerApp>>, metadata: Record<string, unknown>) {
  return app.request(`${TEST_ISSUER}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, Record<string, unknown>]> {
  return [response.status, (await response.json()) as Record<string, unknown>];
}

describe('registerMtlsClientMetadata', () => {
  // RFC 8705 §3.4 / RFC 7591 §3.2.1: the registered value is stored with the client and returned.
  it('should register tls_client_certificate_bound_access_tokens true, keep it with the stored client and return it in the 201 response', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(
      await register(app, { redirect_uris: [REDIRECT_URI], tls_client_certificate_bound_access_tokens: true }),
    );
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body['tls_client_certificate_bound_access_tokens']).toBe(true);
    expect(stored?.registrationMetadata).toMatchObject({
      tls_client_certificate_bound_access_tokens: true,
      dpop_bound_access_tokens: false,
    });
  });

  // RFC 8705 §3.4: "If omitted, the default value is false".
  it.each([
    ['omitted', {}],
    ['false', { tls_client_certificate_bound_access_tokens: false }],
  ])('should register tls_client_certificate_bound_access_tokens %s as false and return it', async (_name, member) => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI], ...member }));
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect(body['tls_client_certificate_bound_access_tokens']).toBe(false);
    expect(stored?.registrationMetadata).toMatchObject({ tls_client_certificate_bound_access_tokens: false });
  });

  // RFC 8705 §3.4: a boolean value; RFC 7591 §3.2.2: invalid_client_metadata for an invalid value.
  it.each([
    ['the string "true"', 'true'],
    ['a number', 1],
    ['null', null],
    ['an object', { value: true }],
  ])('should refuse tls_client_certificate_bound_access_tokens that is %s with an uncacheable 400 invalid_client_metadata, and store nothing', async (_name, value) => {
    const app = await providerApp();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(app, { redirect_uris: [REDIRECT_URI], tls_client_certificate_bound_access_tokens: value });

    expect(response.status).toBe(400);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual(NOT_A_BOOLEAN);
    expect(save).not.toHaveBeenCalled();
  });

  // One token carries one binding: a client that asks for both cannot be given a token.
  it('should refuse a registration with both tls_client_certificate_bound_access_tokens and dpop_bound_access_tokens true, and store nothing', async () => {
    const app = await providerApp();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(app, {
      redirect_uris: [REDIRECT_URI],
      tls_client_certificate_bound_access_tokens: true,
      dpop_bound_access_tokens: true,
    });

    expect(await answerOf(response)).toEqual([400, BOTH_BINDINGS]);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ['only dpop_bound_access_tokens true', { dpop_bound_access_tokens: true }, [false, true]],
    ['only tls_client_certificate_bound_access_tokens true', { tls_client_certificate_bound_access_tokens: true }, [true, false]],
  ])('should register a client with %s', async (_name, member, expected) => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, { redirect_uris: [REDIRECT_URI], ...member }));

    expect(status).toBe(201);
    expect([body['tls_client_certificate_bound_access_tokens'], body['dpop_bound_access_tokens']]).toEqual(expected);
  });

  // The block runs after the metadata is validated: an invalid redirect_uris is the answer.
  it('should answer the other metadata errors first', async () => {
    const app = await providerApp();

    const response = await register(app, { redirect_uris: [], tls_client_certificate_bound_access_tokens: 'yes' });

    expect(await answerOf(response)).toEqual([
      400,
      { error: 'invalid_redirect_uri', error_description: 'redirect_uris must be a non-empty array of strings' },
    ]);
  });

  describe('called by itself', () => {
    const client = { clientId: 'client-1', metadata: { redirect_uris: [REDIRECT_URI] } };

    it('should give the client with the value among its metadata, and change neither argument', () => {
      const metadata = { redirect_uris: [REDIRECT_URI], tls_client_certificate_bound_access_tokens: true };

      const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(metadata, client);

      expect(mtlsRejection).toBeUndefined();
      expect(mtlsClient).toEqual({
        clientId: 'client-1',
        metadata: { redirect_uris: [REDIRECT_URI], tls_client_certificate_bound_access_tokens: true },
      });
      expect(client.metadata).toEqual({ redirect_uris: [REDIRECT_URI] });
    });

    // A custom validator of the registration settings may have registered the member already.
    it('should validate the value an earlier step registered instead of the value of the request', () => {
      const registered = { ...client, metadata: { ...client.metadata, tls_client_certificate_bound_access_tokens: false } };

      const { mtlsClient } = registerMtlsClientMetadata({ tls_client_certificate_bound_access_tokens: true }, registered);

      expect(mtlsClient?.metadata['tls_client_certificate_bound_access_tokens']).toBe(false);
    });

    // dpop_bound_access_tokens is read from the client the DPoP block registered, and from the request without that block.
    it.each([
      ['the registered metadata', { ...client, metadata: { ...client.metadata, dpop_bound_access_tokens: true } }, {}],
      ['the request alone', client, { dpop_bound_access_tokens: true }],
    ])('should refuse both bindings when dpop_bound_access_tokens true is in %s', (_name, registering, requested) => {
      const { mtlsClient, mtlsRejection } = registerMtlsClientMetadata(
        { ...requested, tls_client_certificate_bound_access_tokens: true },
        registering,
      );

      expect(mtlsClient).toBeUndefined();
      expect(mtlsRejection).toEqual({
        status: 400,
        body: BOTH_BINDINGS,
        headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
      });
    });
  });
});
