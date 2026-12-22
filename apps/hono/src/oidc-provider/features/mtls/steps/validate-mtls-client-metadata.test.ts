import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, formPost, TEST_ISSUER } from '../../../../test-support/context.js';
import { TEST_CODE_CHALLENGE } from '../../../../test-support/feature-endpoints.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import { OTHER_CERTIFICATE, clientCertHeader } from '../../../../test-support/mtls.js';
import type { OidcProviderOptions } from '../../../app.js';
import { createClientKeyResolver, createClientResolver } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { dynamicClientStore } from '../../dynamic-client-registration/store.js';
import * as certificateReader from '../certificate.js';
import { registerMtlsClientMetadata, registeredSubjectMetadataOf } from './validate-mtls-client-metadata.js';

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

describe('registerMtlsClientMetadata for a client of tls_client_auth', () => {
  const SUBJECT_NAMES = 'tls_client_auth_san_dns, tls_client_auth_san_uri, tls_client_auth_san_ip, tls_client_auth_san_email';
  const NOT_EXACTLY_ONE = {
    error: 'invalid_client_metadata',
    error_description: `A client of tls_client_auth must register exactly one of ${SUBJECT_NAMES}`,
  };
  const SUBJECT_DN = {
    error: 'invalid_client_metadata',
    error_description: `tls_client_auth_subject_dn is not supported: register one of ${SUBJECT_NAMES}`,
  };

  /** The provider whose registration settings accept tls_client_auth. */
  function providerAppWithTlsClientAuth() {
    return providerApp({ dynamicClientRegistration: { tokenEndpointAuthMethods: ['tls_client_auth'] } });
  }

  /** The metadata of a registration of a client of tls_client_auth, with the members given. */
  function tlsClientAuthRegistration(members: Record<string, unknown>): Record<string, unknown> {
    return { redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: 'tls_client_auth', ...members };
  }

  // RFC 8705 §2.1.2: exactly one of the metadata names the subject; RFC 7591 §3.2.1: the registered value is returned.
  it.each([
    ['tls_client_auth_san_dns', 'client.example.com'],
    ['tls_client_auth_san_uri', 'https://client.example.com/id'],
    ['tls_client_auth_san_ip', '192.0.2.10'],
    ['tls_client_auth_san_ip', '2001:db8::1'],
    ['tls_client_auth_san_email', 'client@example.com'],
  ])('should register the subject %s %s, keep it with the stored client and return it, without a client_secret', async (name, value) => {
    const app = await providerAppWithTlsClientAuth();

    const [status, body] = await answerOf(await register(app, tlsClientAuthRegistration({ [name]: value })));
    const stored = await dynamicClientStore.get(String(body['client_id']));

    expect(status).toBe(201);
    expect([body['token_endpoint_auth_method'], body[name], body['client_secret']]).toEqual(['tls_client_auth', value, undefined]);
    expect(stored?.tokenEndpointAuthMethods).toEqual(['tls_client_auth']);
    expect(stored?.registrationMetadata).toMatchObject({ [name]: value });
  });

  // RFC 8705 §2.1.2: "MUST use exactly one of the below metadata parameters".
  it.each([
    ['no subject', {}],
    ['two subjects', { tls_client_auth_san_dns: 'client.example.com', tls_client_auth_san_email: 'client@example.com' }],
    [
      'all four subjects',
      {
        tls_client_auth_san_dns: 'client.example.com',
        tls_client_auth_san_uri: 'https://client.example.com/id',
        tls_client_auth_san_ip: '192.0.2.10',
        tls_client_auth_san_email: 'client@example.com',
      },
    ],
  ])('should refuse a registration with %s with an uncacheable 400 invalid_client_metadata, and store nothing', async (_name, members) => {
    const app = await providerAppWithTlsClientAuth();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(app, tlsClientAuthRegistration(members));

    expect(response.status).toBe(400);
    expect([response.headers.get('Cache-Control'), response.headers.get('Pragma')]).toEqual(['no-store', 'no-cache']);
    expect(await response.json()).toEqual(NOT_EXACTLY_ONE);
    expect(save).not.toHaveBeenCalled();
  });

  // The subject distinguished name is not compared, so a client registered with it could not authenticate.
  it.each([
    ['alone', {}],
    ['next to a subject alternative name', { tls_client_auth_san_dns: 'client.example.com' }],
  ])('should refuse a registration with tls_client_auth_subject_dn %s, and store nothing', async (_name, members) => {
    const app = await providerAppWithTlsClientAuth();
    const save = vi.spyOn(dynamicClientStore, 'save');

    const response = await register(
      app,
      tlsClientAuthRegistration({ tls_client_auth_subject_dn: 'CN=client.example.com,O=Example Inc.,C=JP', ...members }),
    );

    expect(await answerOf(response)).toEqual([400, SUBJECT_DN]);
    expect(save).not.toHaveBeenCalled();
  });

  // RFC 8705 §2.1.2: each of the metadata is a string.
  it.each<[string, string, unknown, string]>([
    ['an empty string', 'tls_client_auth_san_dns', '', 'tls_client_auth_san_dns must be a non-empty string'],
    ['a list', 'tls_client_auth_san_uri', ['https://client.example.com/id'], 'tls_client_auth_san_uri must be a non-empty string'],
    ['null', 'tls_client_auth_san_email', null, 'tls_client_auth_san_email must be a non-empty string'],
    ['a number', 'tls_client_auth_san_ip', 3221225994, 'tls_client_auth_san_ip must be a non-empty string'],
    ['not an IP address', 'tls_client_auth_san_ip', 'client.example.com', 'tls_client_auth_san_ip must be an IPv4 or IPv6 address'],
    ['an IPv4 address with a prefix length', 'tls_client_auth_san_ip', '192.0.2.0/24', 'tls_client_auth_san_ip must be an IPv4 or IPv6 address'],
  ])('should refuse a subject that is %s', async (_name, name, value, description) => {
    const app = await providerAppWithTlsClientAuth();

    const response = await register(app, tlsClientAuthRegistration({ [name]: value }));

    expect(await answerOf(response)).toEqual([400, { error: 'invalid_client_metadata', error_description: description }]);
  });

  // The subject is the metadata of a client of tls_client_auth: for any other client it is unknown metadata (RFC 7591 §2).
  it('should register a client of another method that sends the subject metadata, without keeping them', async () => {
    const app = await providerAppWithTlsClientAuth();

    const [status, body] = await answerOf(
      await register(app, {
        redirect_uris: [REDIRECT_URI],
        tls_client_auth_san_dns: 'client.example.com',
        tls_client_auth_san_email: 'client@example.com',
        tls_client_auth_subject_dn: 'CN=client.example.com',
      }),
    );

    expect(status).toBe(201);
    expect(body['token_endpoint_auth_method']).toBe('client_secret_basic');
    expect(Object.keys(body).filter((name) => name.startsWith('tls_client_auth_'))).toEqual([]);
  });

  // The registration settings accept tls_client_auth only once it is added to tokenEndpointAuthMethods.
  it('should refuse tls_client_auth while the registration settings do not name it', async () => {
    const app = await providerApp();

    const [status, body] = await answerOf(await register(app, tlsClientAuthRegistration({ tls_client_auth_san_dns: 'client.example.com' })));

    expect(status).toBe(400);
    expect(body['error']).toBe('invalid_client_metadata');
    expect(String(body['error_description'])).toContain('token_endpoint_auth_method must be one of');
  });

  // RFC 8705 §2.1: the registered subject authenticates the client at the endpoints, once the chain of the certificate is validated.
  it('should let the registered client authenticate with a validated certificate that has the subject', async () => {
    const read = certificateReader.readClientCertificate;
    vi.spyOn(certificateReader, 'readClientCertificate').mockImplementation(async (input) => {
      const certificate = await read(input);
      return certificate === undefined ? undefined : { ...certificate, chainVerified: true };
    });
    const app = await providerAppWithTlsClientAuth();
    const [, registered] = await answerOf(await register(app, tlsClientAuthRegistration({ tls_client_auth_san_dns: 'alt.example.com' })));

    const pushed = (headers: Record<string, string>) =>
      app.request(
        formPost(
          '/par',
          {
            client_id: String(registered['client_id']),
            response_type: 'code',
            redirect_uri: REDIRECT_URI,
            scope: 'openid',
            code_challenge: TEST_CODE_CHALLENGE,
            code_challenge_method: 'S256',
          },
          headers,
        ),
      );

    expect((await pushed({ 'Client-Cert': clientCertHeader(OTHER_CERTIFICATE) })).status).toBe(201);
    expect((await pushed({})).status).toBe(401);
  });
});

describe('registeredSubjectMetadataOf', () => {
  it('should read nothing for a client that does not authenticate with tls_client_auth', () => {
    const subject = registeredSubjectMetadataOf(
      { tls_client_auth_subject_dn: 'CN=client.example.com', tls_client_auth_san_dns: 1 },
      { token_endpoint_auth_method: 'private_key_jwt' },
    );

    expect(subject).toEqual({ metadata: {} });
  });

  it('should give the one subject of a client of tls_client_auth', () => {
    const subject = registeredSubjectMetadataOf({ tls_client_auth_san_uri: 'urn:example:client' }, { token_endpoint_auth_method: 'tls_client_auth' });

    expect(subject).toEqual({ metadata: { tls_client_auth_san_uri: 'urn:example:client' } });
  });

  // A custom validator of the registration settings may have registered the member already.
  it('should read the value an earlier step registered instead of the value of the request', () => {
    const subject = registeredSubjectMetadataOf(
      { tls_client_auth_san_dns: 'requested.example.com' },
      { token_endpoint_auth_method: 'tls_client_auth', tls_client_auth_san_dns: 'registered.example.com' },
    );

    expect(subject).toEqual({ metadata: { tls_client_auth_san_dns: 'registered.example.com' } });
  });

  it('should give the reason when a client of tls_client_auth names no subject', () => {
    const subject = registeredSubjectMetadataOf({}, { token_endpoint_auth_method: 'tls_client_auth' });

    expect(subject).toEqual({
      rejection:
        'A client of tls_client_auth must register exactly one of tls_client_auth_san_dns, tls_client_auth_san_uri, tls_client_auth_san_ip, tls_client_auth_san_email',
    });
  });
});
