import { describe, it, expect } from 'vitest';
import { TokenError, TokenErrorCode, verifyClientSecret } from '@maronn-openid-connect/core';
import type {
  ClientInfo,
  ClientResolver,
  PresentedClientCredentials,
  TokenClientInfo,
  TokenClientResolver,
} from '@maronn-openid-connect/core';
import {
  ParError,
  assertParExpiresInSeconds,
  buildPushedAuthorizationResponse,
  createPushedAuthorizationRecord,
  handlePushedAuthorizationRequest,
  rejectForbiddenParParams,
  resolveParClient,
  toParError,
  validatePushedAuthorizationParams,
} from './par-request.js';
import { PAR_REQUEST_URI_PREFIX } from './store-contract.js';
import type {
  PushedAuthorizationRecord,
  PushedAuthorizationRequestStore,
} from './store-contract.js';

type TestClient = ClientInfo & TokenClientInfo;

const BASIC_CLIENT: TestClient = {
  clientId: 'web-app',
  clientSecret: 'secret',
  redirectUris: ['https://client.example/cb'],
  clientType: 'confidential',
  tokenEndpointAuthMethods: ['client_secret_basic'],
};

const POST_CLIENT: TestClient = {
  clientId: 'post-app',
  clientSecret: 'secret',
  redirectUris: ['https://client.example/cb'],
  clientType: 'confidential',
  tokenEndpointAuthMethods: ['client_secret_post'],
};

const PUBLIC_CLIENT: TestClient = {
  clientId: 'spa-app',
  redirectUris: ['https://spa.example/cb'],
  clientType: 'public',
  tokenEndpointAuthMethods: ['none'],
};

const PRIVATE_KEY_JWT_CLIENT: TestClient = {
  clientId: 'jwt-app',
  redirectUris: ['https://client.example/cb'],
  clientType: 'confidential',
  tokenEndpointAuthMethods: ['private_key_jwt'],
};

const SELF_SIGNED_MTLS_CLIENT: TestClient = {
  clientId: 'mtls-app',
  redirectUris: ['https://client.example/cb'],
  clientType: 'confidential',
  tokenEndpointAuthMethods: ['self_signed_tls_client_auth'],
};

const TEST_CLIENTS: readonly TestClient[] = [
  BASIC_CLIENT,
  POST_CLIENT,
  PUBLIC_CLIENT,
  PRIVATE_KEY_JWT_CLIENT,
  SELF_SIGNED_MTLS_CLIENT,
];

function createClientResolver(): ClientResolver & TokenClientResolver {
  return {
    async findClient(clientId: string): Promise<TestClient | null> {
      return TEST_CLIENTS.find((client) => client.clientId === clientId) ?? null;
    },
  };
}

class RecordingStore implements PushedAuthorizationRequestStore {
  readonly saved: PushedAuthorizationRecord[] = [];

  async save(record: PushedAuthorizationRecord): Promise<void> {
    this.saved.push(record);
  }

  async consume(requestUri: string): Promise<PushedAuthorizationRecord | null> {
    const index = this.saved.findIndex((entry) => entry.requestUri === requestUri);
    if (index === -1) return null;
    const [record] = this.saved.splice(index, 1);
    return record ?? null;
  }
}

/** RFC 9126 §2.1 の例と同じ、認可エンドポイントへ送るのと同じパラメータ一式。 */
function validParams(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    response_type: 'code',
    client_id: 'web-app',
    redirect_uri: 'https://client.example/cb',
    scope: 'openid profile',
    state: 'af0ifjsldkj',
    nonce: 'n-0S6_WzA2Mj',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
    ...overrides,
  };
}

/** `client_secret_basic` 用の Authorization ヘッダ（RFC 6749 §2.3.1）。 */
function basicHeader(clientId: string, clientSecret: string): string {
  return 'Basic ' + btoa(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`);
}

/** `private_key_jwt` のクライアント（jwt-app）が送るパラメータ一式（OIDC Core 1.0 §9）。 */
function privateKeyJwtParams(): Record<string, string> {
  return validParams({
    client_id: 'jwt-app',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: 'header.payload.signature',
  });
}

/** シークレットだけを照合する OP の検証（core の verifyClientSecret）。 */
function verifySecretOnly(client: TokenClientInfo, presented: PresentedClientCredentials): Promise<void> {
  return verifyClientSecret(client, presented.clientSecret);
}

describe('rejectForbiddenParParams', () => {
  it('should reject a request_uri parameter in the pushed request body', () => {
    // RFC 9126 §2.1: "the request_uri authorization request parameter is one exception
    // and it MUST NOT be provided."
    expect(() => rejectForbiddenParParams(validParams({ request_uri: 'urn:x' }))).toThrowError(
      new ParError('invalid_request', 'request_uri MUST NOT be included in a pushed authorization request'),
    );
  });

  it('should reject a request parameter because PAR with a Request Object is out of scope', () => {
    expect(() => rejectForbiddenParParams(validParams({ request: 'eyJhbGciOiJSUzI1NiJ9.e30.sig' }))).toThrowError(
      new ParError('invalid_request', 'The request parameter (Request Object) is not supported by this pushed authorization request endpoint'),
    );
  });

  it('should accept a body that carries neither request_uri nor request', () => {
    expect(rejectForbiddenParParams(validParams())).toBe(undefined);
  });
});

describe('assertParExpiresInSeconds', () => {
  it('should accept the lower bound of 5 seconds', () => {
    expect(assertParExpiresInSeconds(5)).toBe(undefined);
  });

  it('should accept the upper bound of 600 seconds', () => {
    expect(assertParExpiresInSeconds(600)).toBe(undefined);
  });

  it('should reject a value below the RFC 9126 recommended range', () => {
    expect(() => assertParExpiresInSeconds(4)).toThrowError(
      new RangeError('expiresInSeconds must be an integer between 5 and 600 (RFC 9126 §2.2), received 4'),
    );
  });

  it('should reject a value above the RFC 9126 recommended range', () => {
    expect(() => assertParExpiresInSeconds(601)).toThrowError(
      new RangeError('expiresInSeconds must be an integer between 5 and 600 (RFC 9126 §2.2), received 601'),
    );
  });

  it('should reject a non-integer value', () => {
    expect(() => assertParExpiresInSeconds(60.5)).toThrowError(
      new RangeError('expiresInSeconds must be an integer between 5 and 600 (RFC 9126 §2.2), received 60.5'),
    );
  });
});

describe('resolveParClient', () => {
  // OIDC Core 1.0 §9: the caller verifies the client assertion it gets back.
  it('should return the client and the client assertion of a private_key_jwt client', async () => {
    const { client, presented } = await resolveParClient({
      params: validParams({
        client_id: 'jwt-app',
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: 'header.payload.signature',
      }),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
    });

    expect(client.clientId).toBe('jwt-app');
    expect(presented).toEqual({ clientId: 'jwt-app', clientAssertion: 'header.payload.signature', method: 'private_key_jwt' });
  });

  it('should reject a client_secret_post request of a private_key_jwt client with a ParError', async () => {
    await expect(
      resolveParClient({
        params: validParams({ client_id: 'jwt-app', client_secret: 'secret' }),
        authorizationHeader: '',
        clientResolver: createClientResolver(),
      }),
    ).rejects.toMatchObject({ code: 'invalid_client' });
  });

  // RFC 8705 §2: the caller matched the client certificate and hands the result over.
  it('should return the method of the certificate authentication the caller hands over', async () => {
    const { client, presented } = await resolveParClient({
      params: validParams({ client_id: 'mtls-app' }),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
      mutualTls: { clientId: 'mtls-app', method: 'self_signed_tls_client_auth' },
    });

    expect(client.clientId).toBe('mtls-app');
    expect(presented).toEqual({ clientId: 'mtls-app', clientSecret: undefined, method: 'self_signed_tls_client_auth' });
  });

  it('should reject a request of a certificate client without a certificate authentication with a ParError', async () => {
    await expect(
      resolveParClient({
        params: validParams({ client_id: 'mtls-app' }),
        authorizationHeader: '',
        clientResolver: createClientResolver(),
      }),
    ).rejects.toMatchObject({ code: 'invalid_client' });
  });

  it('should reject a certificate authentication of another client with a ParError', async () => {
    await expect(
      resolveParClient({
        params: validParams({ client_id: 'mtls-app' }),
        authorizationHeader: '',
        clientResolver: createClientResolver(),
        mutualTls: { clientId: 'other-app', method: 'self_signed_tls_client_auth' },
      }),
    ).rejects.toMatchObject({ code: 'invalid_client' });
  });

  it('should leave the credential unchecked so the caller verifies it', async () => {
    const { presented } = await resolveParClient({
      params: validParams(),
      authorizationHeader: basicHeader('web-app', 'wrong-secret'),
      clientResolver: createClientResolver(),
    });

    expect(presented).toEqual({ clientId: 'web-app', clientSecret: 'wrong-secret', method: 'client_secret_basic' });
  });

  it('should return the Basic credentials for client_secret_basic with client_id in the body', async () => {
    // RFC 9126 §2.1: client_id is a required authorization request parameter, so it is
    // present in the body even when the client authenticates with HTTP Basic.
    const { presented } = await resolveParClient({
      params: validParams(),
      authorizationHeader: basicHeader('web-app', 'secret'),
      clientResolver: createClientResolver(),
    });

    expect(presented).toEqual({ clientId: 'web-app', clientSecret: 'secret', method: 'client_secret_basic' });
  });

  it('should return the body credentials for client_secret_post', async () => {
    const { presented } = await resolveParClient({
      params: validParams({ client_id: 'post-app', client_secret: 'post-secret' }),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
    });

    expect(presented).toEqual({ clientId: 'post-app', clientSecret: 'post-secret', method: 'client_secret_post' });
  });

  it('should return the method none for a public client presenting only client_id', async () => {
    const { client, presented } = await resolveParClient({
      params: validParams({ client_id: 'spa-app', redirect_uri: 'https://spa.example/cb' }),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
    });

    expect(client.clientId).toBe('spa-app');
    expect(presented).toEqual({ clientId: 'spa-app', method: 'none' });
  });

  it('should resolve the client with Basic when the body carries an empty client_secret', async () => {
    // RFC 6749 §3.2: "Parameters sent without a value MUST be treated as if they
    // were omitted from the request." — the token endpoint normalizes an empty
    // client_secret to "not presented", and RFC 9126 §2.1 requires the PAR
    // endpoint to authenticate the client the same way.
    const { presented } = await resolveParClient({
      params: validParams({ client_secret: '' }),
      authorizationHeader: basicHeader('web-app', 'header-secret'),
      clientResolver: createClientResolver(),
    });

    expect(presented).toEqual({ clientId: 'web-app', clientSecret: 'header-secret', method: 'client_secret_basic' });
  });

  it('should use the body credentials when a non-Basic Authorization header is present', async () => {
    // The token endpoint keys header authentication on the Basic scheme and
    // ignores other schemes (e.g. a Bearer header injected by a gateway), so
    // the PAR endpoint must do the same (RFC 9126 §2.1).
    const { presented } = await resolveParClient({
      params: validParams({ client_id: 'post-app', client_secret: 'body-secret' }),
      authorizationHeader: 'Bearer gateway-injected-token',
      clientResolver: createClientResolver(),
    });

    expect(presented).toEqual({ clientId: 'post-app', clientSecret: 'body-secret', method: 'client_secret_post' });
  });

  it('should reject a body client_secret combined with a Basic Authorization header', async () => {
    // OAuth 2.1 §2.3: a client MUST NOT use more than one authentication method.
    await expect(
      resolveParClient({
        params: validParams({ client_secret: 'secret' }),
        authorizationHeader: basicHeader('web-app', 'secret'),
        clientResolver: createClientResolver(),
      }),
    ).rejects.toThrowError(
      new ParError('invalid_request', 'Multiple client authentication methods provided. Use either Authorization header or request body, not both.'),
    );
  });

  it('should reject a body client_id that differs from the Basic-authenticated client', async () => {
    await expect(
      resolveParClient({
        params: validParams({ client_id: 'spa-app' }),
        authorizationHeader: basicHeader('web-app', 'secret'),
        clientResolver: createClientResolver(),
      }),
    ).rejects.toThrowError(
      new ParError('invalid_request', 'client_id in request body does not match the Authorization header'),
    );
  });

  it('should reject an unknown client with invalid_client', async () => {
    await expect(
      resolveParClient({
        params: validParams({ client_id: 'unknown' }),
        authorizationHeader: '',
        clientResolver: createClientResolver(),
      }),
    ).rejects.toThrowError(new ParError('invalid_client', 'Client authentication failed'));
  });
});

describe('toParError', () => {
  it('should turn a TokenError of the client authentication into a ParError of the same code', () => {
    const error = toParError(new TokenError(TokenErrorCode.InvalidClient, 'client_assertion signature verification failed'));

    expect(error).toBeInstanceOf(ParError);
    expect(error).toMatchObject({ code: 'invalid_client', errorDescription: 'client_assertion signature verification failed' });
  });

  it('should leave an error other than the OAuth errors as it is', () => {
    const failure = new Error('database is down');

    expect(toParError(failure)).toBe(failure);
  });
});

describe('ParError', () => {
  it('should map invalid_client to HTTP 401', () => {
    expect(new ParError('invalid_client', 'Client authentication failed').statusCode).toBe(401);
  });

  it('should map invalid_request to HTTP 400', () => {
    expect(new ParError('invalid_request', 'bad request').statusCode).toBe(400);
  });

  it('should return a Basic challenge for invalid_client', () => {
    expect(new ParError('invalid_client', 'Client authentication failed').wwwAuthenticate).toBe(
      'Basic realm="Client Authentication"',
    );
  });

  it('should not return a challenge for errors other than invalid_client', () => {
    expect(new ParError('invalid_request', 'bad request').wwwAuthenticate).toBe(undefined);
  });

  it('should sanitize the error description to the RFC 6749 §5.2 character set', () => {
    expect(new ParError('invalid_request', 'bad "quoted"\nvalue').errorDescription).toBe(
      'bad ?quoted??value',
    );
  });
});

describe('validatePushedAuthorizationParams', () => {
  it('should resolve for a well-formed pushed request', async () => {
    await expect(
      validatePushedAuthorizationParams(
        { ...validParams(), client_id: 'web-app' },
        createClientResolver(),
      ),
    ).resolves.toBeUndefined();
  });

  // RFC 9126 §3: PAR combined with a Request Object is not supported, so the
  // request parameter is rejected without being parsed, even when this step is
  // called without rejectForbiddenParParams() in front of it.
  it('should map a request parameter to invalid_request without parsing it', async () => {
    await expect(
      validatePushedAuthorizationParams(
        { ...validParams(), request: 'not-a-jwt' },
        createClientResolver(),
      ),
    ).rejects.toThrowError(
      new ParError('invalid_request', 'request parameter (Request Object) is not supported'),
    );
  });

  it('should map an invalid prompt value to invalid_request', async () => {
    await expect(
      validatePushedAuthorizationParams({ ...validParams(), prompt: 'none login' }, createClientResolver()),
    ).rejects.toMatchObject({ code: 'invalid_request', statusCode: 400 });
  });

  it('should allow an omitted PKCE for a confidential client when allowNonPkceAuthorizationCodeFlow is enabled', async () => {
    const params = validParams();
    delete params['code_challenge'];
    delete params['code_challenge_method'];

    await expect(
      validatePushedAuthorizationParams(params, createClientResolver(), {
        allowNonPkceAuthorizationCodeFlow: true,
      }),
    ).resolves.toBeUndefined();
  });

  it('should map an unregistered redirect_uri to invalid_request', async () => {
    await expect(
      validatePushedAuthorizationParams(
        { ...validParams(), redirect_uri: 'https://attacker.example/cb' },
        createClientResolver(),
      ),
    ).rejects.toMatchObject({ code: 'invalid_request', statusCode: 400 });
  });

  it('should map a missing openid scope to invalid_scope', async () => {
    await expect(
      validatePushedAuthorizationParams({ ...validParams(), scope: 'profile' }, createClientResolver()),
    ).rejects.toMatchObject({ code: 'invalid_scope', statusCode: 400 });
  });

  // RFC 9126 §2.1: 認可エンドポイントと同じ規則で検証する。openid を必須にしない OP では、
  // PAR も openid のないリクエストを受け付ける。
  it('should accept a scope without openid when requireOpenIdScope is false', async () => {
    await expect(
      validatePushedAuthorizationParams({ ...validParams(), scope: 'reports.read' }, createClientResolver(), {
        requireOpenIdScope: false,
      }),
    ).resolves.toBeUndefined();
  });

  it('should map a missing scope to invalid_scope when requireOpenIdScope is false', async () => {
    const { scope: _scope, ...withoutScope } = validParams();
    await expect(
      validatePushedAuthorizationParams(withoutScope, createClientResolver(), {
        requireOpenIdScope: false,
      }),
    ).rejects.toMatchObject({ code: 'invalid_scope', statusCode: 400 });
  });

  it('should map an unsupported response_type to unsupported_response_type', async () => {
    await expect(
      validatePushedAuthorizationParams({ ...validParams(), response_type: 'token' }, createClientResolver()),
    ).rejects.toMatchObject({ code: 'unsupported_response_type', statusCode: 400 });
  });

  it('should map an unknown client to invalid_request', async () => {
    await expect(
      validatePushedAuthorizationParams({ ...validParams(), client_id: 'unknown' }, createClientResolver()),
    ).rejects.toMatchObject({ code: 'invalid_request', statusCode: 400 });
  });

  it('should never redirect: the thrown error carries no redirect target', async () => {
    // RFC 9126 §2.3: PAR errors are returned as token-endpoint style JSON, never as a redirect.
    const error = await validatePushedAuthorizationParams(
      { ...validParams(), scope: 'profile' },
      createClientResolver(),
    ).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ParError);
    expect(Object.hasOwn(error as object, 'redirectUri')).toBe(false);
  });
});

describe('createPushedAuthorizationRecord', () => {
  it('should issue a request_uri using the RFC 9126 §2.2 URN form', async () => {
    const store = new RecordingStore();
    const record = await createPushedAuthorizationRecord({
      clientId: 'web-app',
      params: validParams(),
      store,
      now: new Date('2026-07-29T00:00:00.000Z'),
    });

    expect(record.requestUri.startsWith(PAR_REQUEST_URI_PREFIX)).toBe(true);
  });

  it('should generate a 256-bit base64url reference value', async () => {
    // RFC 9126 §2.2 / §7.1: the reference value MUST be created with a cryptographically
    // strong PRNG. generateRandomString(32) yields 32 bytes = 43 base64url characters.
    const store = new RecordingStore();
    const record = await createPushedAuthorizationRecord({
      clientId: 'web-app',
      params: validParams(),
      store,
      now: new Date('2026-07-29T00:00:00.000Z'),
    });
    const reference = record.requestUri.slice(PAR_REQUEST_URI_PREFIX.length);

    expect(reference.length).toBe(43);
    expect(/^[A-Za-z0-9_-]{43}$/.test(reference)).toBe(true);
  });

  it('should produce a different reference value on every call', async () => {
    const store = new RecordingStore();
    const first = await createPushedAuthorizationRecord({ clientId: 'web-app', params: validParams(), store });
    const second = await createPushedAuthorizationRecord({ clientId: 'web-app', params: validParams(), store });

    expect(first.requestUri === second.requestUri).toBe(false);
  });

  it('should default the lifetime to 60 seconds', async () => {
    const store = new RecordingStore();
    const record = await createPushedAuthorizationRecord({
      clientId: 'web-app',
      params: validParams(),
      store,
      now: new Date('2026-07-29T00:00:00.000Z'),
    });

    expect(record.expiresAt.toISOString()).toBe('2026-07-29T00:01:00.000Z');
  });

  it('should honor a configured lifetime', async () => {
    const store = new RecordingStore();
    const record = await createPushedAuthorizationRecord({
      clientId: 'web-app',
      params: validParams(),
      store,
      expiresInSeconds: 120,
      now: new Date('2026-07-29T00:00:00.000Z'),
    });

    expect(record.expiresAt.toISOString()).toBe('2026-07-29T00:02:00.000Z');
  });

  it('should reject a lifetime outside the RFC 9126 recommended range', async () => {
    const store = new RecordingStore();

    await expect(
      createPushedAuthorizationRecord({ clientId: 'web-app', params: validParams(), store, expiresInSeconds: 601 }),
    ).rejects.toThrowError(
      new RangeError('expiresInSeconds must be an integer between 5 and 600 (RFC 9126 §2.2), received 601'),
    );
  });

  it('should persist the pushed parameters with the authenticated client_id', async () => {
    const store = new RecordingStore();
    const now = new Date('2026-07-29T00:00:00.000Z');
    const record = await createPushedAuthorizationRecord({
      clientId: 'web-app',
      params: validParams({ client_id: 'web-app' }),
      store,
      now,
    });

    expect(store.saved).toEqual([
      {
        requestUri: record.requestUri,
        clientId: 'web-app',
        params: validParams(),
        createdAt: now,
        expiresAt: new Date('2026-07-29T00:01:00.000Z'),
      },
    ]);
  });

  it('should normalize client_id in the stored parameters to the authenticated client', async () => {
    const store = new RecordingStore();
    const params = validParams();
    delete params['client_id'];
    const record = await createPushedAuthorizationRecord({ clientId: 'web-app', params, store });

    expect(record.params['client_id']).toBe('web-app');
  });

  it('should never persist the client credentials presented for authentication', async () => {
    const store = new RecordingStore();
    const record = await createPushedAuthorizationRecord({
      clientId: 'post-app',
      params: validParams({
        client_id: 'post-app',
        client_secret: 'secret',
        client_assertion: 'assertion',
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      }),
      store,
    });

    expect(record.params).toEqual(validParams({ client_id: 'post-app' }));
  });

  it('should not mutate the caller-supplied parameters', async () => {
    const store = new RecordingStore();
    const params = validParams();
    delete params['client_id'];
    await createPushedAuthorizationRecord({ clientId: 'web-app', params, store });

    expect(params['client_id']).toBe(undefined);
  });
});

describe('buildPushedAuthorizationResponse', () => {
  it('should return the request_uri and the lifetime in seconds', () => {
    const response = buildPushedAuthorizationResponse({
      requestUri: `${PAR_REQUEST_URI_PREFIX}ref`,
      clientId: 'web-app',
      params: validParams(),
      createdAt: new Date('2026-07-29T00:00:00.000Z'),
      expiresAt: new Date('2026-07-29T00:01:00.000Z'),
    });

    expect(response).toEqual({
      requestUri: `${PAR_REQUEST_URI_PREFIX}ref`,
      expiresIn: 60,
    });
  });
});

describe('handlePushedAuthorizationRequest', () => {
  it('should store the request and return a 60 second request_uri for a confidential client', async () => {
    const store = new RecordingStore();
    const response = await handlePushedAuthorizationRequest({
      params: validParams(),
      authorizationHeader: basicHeader('web-app', 'secret'),
      clientResolver: createClientResolver(),
      verifyClientCredential: verifySecretOnly,
      store,
      validationOptions: {},
      now: new Date('2026-07-29T00:00:00.000Z'),
    });

    expect(response).toEqual({
      requestUri: store.saved[0]?.requestUri,
      expiresIn: 60,
    });
    expect(store.saved).toEqual([
      {
        requestUri: store.saved[0]?.requestUri,
        clientId: 'web-app',
        params: validParams(),
        createdAt: new Date('2026-07-29T00:00:00.000Z'),
        expiresAt: new Date('2026-07-29T00:01:00.000Z'),
      },
    ]);
  });

  it('should accept a public client that presents only client_id', async () => {
    const store = new RecordingStore();
    const response = await handlePushedAuthorizationRequest({
      params: validParams({ client_id: 'spa-app', redirect_uri: 'https://spa.example/cb' }),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
      verifyClientCredential: verifySecretOnly,
      store,
      validationOptions: {},
      now: new Date('2026-07-29T00:00:00.000Z'),
    });

    expect(response.expiresIn).toBe(60);
    expect(store.saved[0]?.clientId).toBe('spa-app');
  });

  it('should not store a record when client authentication fails', async () => {
    const store = new RecordingStore();

    await expect(
      handlePushedAuthorizationRequest({
        params: validParams(),
        authorizationHeader: basicHeader('web-app', 'wrong-secret'),
        clientResolver: createClientResolver(),
        verifyClientCredential: verifySecretOnly,
        store,
        validationOptions: {},
      }),
    ).rejects.toThrowError(new ParError('invalid_client', 'Client authentication failed'));
    expect(store.saved).toEqual([]);
  });

  it('should not store a record when the pushed parameters are invalid', async () => {
    const store = new RecordingStore();

    await expect(
      handlePushedAuthorizationRequest({
        params: validParams({ redirect_uri: 'https://attacker.example/cb' }),
        authorizationHeader: basicHeader('web-app', 'secret'),
        clientResolver: createClientResolver(),
        verifyClientCredential: verifySecretOnly,
        store,
        validationOptions: {},
      }),
    ).rejects.toMatchObject({ code: 'invalid_request', statusCode: 400 });
    expect(store.saved).toEqual([]);
  });

  it('should reject a request_uri in the body before authenticating', async () => {
    const store = new RecordingStore();

    await expect(
      handlePushedAuthorizationRequest({
        params: validParams({ request_uri: `${PAR_REQUEST_URI_PREFIX}x` }),
        authorizationHeader: basicHeader('web-app', 'secret'),
        clientResolver: createClientResolver(),
        verifyClientCredential: verifySecretOnly,
        store,
        validationOptions: {},
      }),
    ).rejects.toThrowError(
      new ParError('invalid_request', 'request_uri MUST NOT be included in a pushed authorization request'),
    );
    expect(store.saved).toEqual([]);
  });

  it('should reject a PKCE-less request from a public client', async () => {
    // OAuth 2.1 §4.1.1: PKCE is required. The pushed request is validated exactly as
    // an authorization request would be (RFC 9126 §2.1).
    const store = new RecordingStore();
    const params = validParams({ client_id: 'spa-app', redirect_uri: 'https://spa.example/cb' });
    delete params['code_challenge'];
    delete params['code_challenge_method'];

    await expect(
      handlePushedAuthorizationRequest({
        params,
        authorizationHeader: '',
        clientResolver: createClientResolver(),
        verifyClientCredential: verifySecretOnly,
        store,
        validationOptions: {},
      }),
    ).rejects.toMatchObject({ code: 'invalid_request', statusCode: 400 });
  });

  // OIDC Core 1.0 §9: the caller's verification checks the client assertion.
  it('should hand the client assertion of a private_key_jwt client to the credential verification', async () => {
    const store = new RecordingStore();
    const received: Array<[string, PresentedClientCredentials]> = [];

    await handlePushedAuthorizationRequest({
      params: privateKeyJwtParams(),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
      verifyClientCredential: async (client, presented) => {
        received.push([client.clientId, presented]);
      },
      store,
      validationOptions: {},
    });

    expect(received).toEqual([
      ['jwt-app', { clientId: 'jwt-app', clientAssertion: 'header.payload.signature', method: 'private_key_jwt' }],
    ]);
  });

  it('should store the request of a private_key_jwt client without the client assertion', async () => {
    const store = new RecordingStore();

    await handlePushedAuthorizationRequest({
      params: privateKeyJwtParams(),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
      verifyClientCredential: async () => {},
      store,
      validationOptions: {},
    });

    expect(store.saved[0]?.params).toEqual(validParams({ client_id: 'jwt-app' }));
  });

  it('should turn a TokenError of the credential verification into a 401 invalid_client', async () => {
    const store = new RecordingStore();

    const error = await handlePushedAuthorizationRequest({
      params: privateKeyJwtParams(),
      authorizationHeader: '',
      clientResolver: createClientResolver(),
      verifyClientCredential: async () => {
        throw new TokenError(TokenErrorCode.InvalidClient, 'client_assertion has expired');
      },
      store,
      validationOptions: {},
    }).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ParError);
    expect(error).toMatchObject({ code: 'invalid_client', errorDescription: 'client_assertion has expired', statusCode: 401 });
    expect(store.saved).toEqual([]);
  });

  it('should rethrow an error other than the OAuth errors from the credential verification', async () => {
    const store = new RecordingStore();
    const failure = new Error('client JWKS could not be fetched');

    await expect(
      handlePushedAuthorizationRequest({
        params: privateKeyJwtParams(),
        authorizationHeader: '',
        clientResolver: createClientResolver(),
        verifyClientCredential: async () => {
          throw failure;
        },
        store,
        validationOptions: {},
      }),
    ).rejects.toBe(failure);
    expect(store.saved).toEqual([]);
  });
});
