import {
  AuthorizationError,
  signJwt,
  type ClientInfo,
  type Jwk,
  type SigningKey,
} from '@maronn-openid-connect/core';
import { describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { es256Key, signRs256Jwt, unsignedJwt } from '../../../../test-support/feature-endpoints.js';
import { rs256Key } from '../../../../test-support/keys.js';
import type { ClientKeyResolverDependencies } from '../../../client-jwks-uri.js';
import type { AuthorizationRequestInput } from '../../../endpoints/authorize/outcome.js';
import { createProviderConfig, type ProviderConfig, type RegisteredClient } from '../../../config.js';
import { registerClient } from '../../../db/memory/clients.js';
import { resolveRequestObject } from './resolve-request-object.js';

const REDIRECT_URI = 'https://rp.example.com/callback';
const client: ClientInfo = { clientId: 'ro-client', redirectUris: [REDIRECT_URI] };

const QUERY = { client_id: 'ro-client', response_type: 'code', scope: 'openid', state: 'query-state' };
const CLAIMS = {
  iss: 'ro-client',
  aud: 'https://op.example.com',
  client_id: 'ro-client',
  response_type: 'code',
  redirect_uri: REDIRECT_URI,
  scope: 'openid profile',
  state: 'ro-state',
  nonce: 'nonce-1',
};

/** The dependencies of a provider that registered ro-client (with a request_object key unless registerKeys is false), and the key. */
async function dependenciesWithClient(config: Partial<ProviderConfig> = {}, registerKeys = true) {
  const dependencies = await providerDependencies({ options: { config } });
  const clientKey = await rs256Key('ro-client-key');
  await registerClient(dependencies.db, {
    clientId: 'ro-client',
    redirectUris: [REDIRECT_URI],
    ...(registerKeys ? { keys: { request_object: { keys: [clientKey.publicJwk as Jwk] } } } : {}),
  });
  return { ...dependencies, clientKey };
}

/** The query parameters of ro-client, with the Request Object as request when one is given. */
function paramsWith(request?: string): AuthorizationRequestInput {
  return (request === undefined ? { ...QUERY } : { ...QUERY, request }) as AuthorizationRequestInput;
}

let jwksUriCount = 0;

/** The public JWK a jwks_uri publishes for a signing key. */
function publishedJwk(key: SigningKey): Record<string, unknown> {
  return { ...key.publicJwk, kid: key.keyId };
}

/**
 * The dependencies of a provider whose ClientKeyResolver hands out the keys of
 * the jwks_uri of ro-client (the default resolver of app.ts), fetched with a stub.
 */
async function dependenciesWithJwksUriClient(
  input: { config?: Partial<ProviderConfig>; requestObjectSigningAlg?: string; published: SigningKey[][] },
) {
  jwksUriCount += 1;
  const responses = [...input.published];
  const fetch = vi.fn(async () =>
    new Response(JSON.stringify({ keys: (responses.shift() ?? []).map(publishedJwk) }), { status: 200 }),
  );
  const dependencies = await providerDependencies({ options: { config: input.config ?? {}, outboundFetch: fetch } });
  await registerClient(dependencies.db, {
    clientId: 'ro-client',
    redirectUris: [REDIRECT_URI],
    jwksUri: `https://rp-${jwksUriCount}.example.com/jwks.json`,
    ...(input.requestObjectSigningAlg === undefined ? {} : { requestObjectSigningAlg: input.requestObjectSigningAlg }),
  });
  return { ...dependencies, fetch };
}

/** A compact JWS of the payload, signed with ES256 and the key's kid. */
async function signEs256Jwt(payload: Record<string, unknown>, key: SigningKey): Promise<string> {
  return signJwt({ alg: 'ES256', kid: key.keyId }, payload, key.privateKey);
}

describe('resolveRequestObject', () => {
  it('should return a copy of the query parameters without reading keys when there is no request parameter', async () => {
    const findClientKeys = vi.fn();
    const deps: ClientKeyResolverDependencies = {
      config: createProviderConfig(),
      clientResolver: { findClient: vi.fn() },
      clientKeyResolver: { findClientKeys },
    };

    const params = paramsWith();

    const resolved = await resolveRequestObject(deps, params, client);

    expect(resolved).toEqual({ effectiveParams: QUERY });
    expect(resolved.effectiveParams).not.toBe(params);
    expect(findClientKeys).not.toHaveBeenCalled();
  });

  // OIDC Core 1.0 §6.1 / §6.3.2: verified with the client's request_object keys;
  // its claims supersede the query parameters.
  it('should overlay the claims of a Request Object signed with a registered key', async () => {
    const { deps, clientKey } = await dependenciesWithClient();
    const request = await signRs256Jwt(CLAIMS, clientKey);

    const resolved = await resolveRequestObject(deps, paramsWith(request), client);

    expect(resolved).toEqual({
      effectiveParams: {
        client_id: 'ro-client',
        response_type: 'code',
        redirect_uri: REDIRECT_URI,
        scope: 'openid profile',
        state: 'ro-state',
        nonce: 'nonce-1',
        request,
      },
      requestObjectClaims: CLAIMS,
    });
  });

  // RFC 7515 §4.1.4: the kid of the header names the key, so a resolver can look for that key.
  it('should look for the request_object keys of the client with the kid of the Request Object', async () => {
    const { deps, clientKey } = await dependenciesWithClient();
    const findClientKeys = vi.spyOn(deps.clientKeyResolver, 'findClientKeys');

    await resolveRequestObject(deps, paramsWith(await signRs256Jwt(CLAIMS, clientKey)), client);

    expect(findClientKeys).toHaveBeenCalledWith('ro-client', 'request_object', { kid: 'ro-client-key' });
  });

  // OIDC Core 1.0 §6.3: an unverifiable Request Object is invalid_request_object,
  // and its redirect_uri is not trusted (no redirect).
  it('should reject a Request Object signed with a key the client did not register', async () => {
    const { deps } = await dependenciesWithClient();
    const request = await signRs256Jwt(CLAIMS, await rs256Key('ro-client-key-2'));

    const resolving = resolveRequestObject(deps, paramsWith(request), client);

    await expect(resolving).rejects.toBeInstanceOf(AuthorizationError);
    await expect(resolving).rejects.toMatchObject({
      error: 'invalid_request_object',
      errorDescription: 'no JWK matched the request object header (kid)',
      redirectable: false,
    });
  });

  it('should reject a signed Request Object of a client that registered no request_object keys', async () => {
    const { deps, clientKey } = await dependenciesWithClient({}, false);
    const request = await signRs256Jwt(CLAIMS, clientKey);

    await expect(resolveRequestObject(deps, paramsWith(request), client)).rejects.toMatchObject({
      error: 'invalid_request_object',
      errorDescription: 'no JWKS registered to verify the request object signature',
    });
  });

  // UC-1 / UC-2: RFC 7591 §2 jwks_uri, OIDC Core 1.0 §10.1.1.
  describe('Request Objects of a client with a jwks_uri', () => {
    it('should verify a Request Object with the keys of the jwks_uri of the client', async () => {
      const key = await rs256Key('ro-uri-key-1');
      const { deps, fetch } = await dependenciesWithJwksUriClient({ published: [[key]] });
      const request = await signRs256Jwt(CLAIMS, key);

      const resolved = await resolveRequestObject(deps, paramsWith(request), client);

      expect(resolved.requestObjectClaims).toEqual(CLAIMS);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('should fetch the jwks_uri again for the kid of a key the client added', async () => {
      const oldKey = await rs256Key('ro-uri-key-1');
      const newKey = await rs256Key('ro-uri-key-2');
      const { deps, fetch } = await dependenciesWithJwksUriClient({
        config: { clientJwksUriRefetchIntervalSeconds: 0 },
        published: [[oldKey], [oldKey, newKey]],
      });

      await resolveRequestObject(deps, paramsWith(await signRs256Jwt(CLAIMS, oldKey)), client);
      const resolved = await resolveRequestObject(deps, paramsWith(await signRs256Jwt(CLAIMS, newKey)), client);

      expect(resolved.requestObjectClaims).toEqual(CLAIMS);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    // UC-18
    it('should reject a Request Object signed with a key the jwks_uri does not publish', async () => {
      const { deps } = await dependenciesWithJwksUriClient({ published: [[await rs256Key('ro-uri-key-1')], []] });
      const request = await signRs256Jwt(CLAIMS, await rs256Key('ro-uri-key-unpublished'));

      await expect(resolveRequestObject(deps, paramsWith(request), client)).rejects.toMatchObject({
        error: 'invalid_request_object',
        errorDescription: 'no JWK matched the request object header (kid)',
        redirectable: false,
      });
    });
  });

  // UC-8 / UC-14: OIDC Core 1.0 §6.3.2.
  describe('request_object_signing_alg', () => {
    it('should accept an ES256 Request Object of a client that registered ES256', async () => {
      const key = await es256Key('ro-es256-key');
      const { deps } = await dependenciesWithJwksUriClient({ requestObjectSigningAlg: 'ES256', published: [[key]] });
      const registered: RegisteredClient = { ...client, requestObjectSigningAlg: 'ES256' };

      const resolved = await resolveRequestObject(deps, paramsWith(await signEs256Jwt(CLAIMS, key)), registered);

      expect(resolved.requestObjectClaims).toEqual(CLAIMS);
    });

    it('should reject an RS256 Request Object of a client that registered ES256 without fetching keys', async () => {
      const key = await rs256Key('ro-uri-key-1');
      const { deps, fetch } = await dependenciesWithJwksUriClient({ requestObjectSigningAlg: 'ES256', published: [[key]] });
      const registered: RegisteredClient = { ...client, requestObjectSigningAlg: 'ES256' };

      await expect(resolveRequestObject(deps, paramsWith(await signRs256Jwt(CLAIMS, key)), registered)).rejects.toMatchObject({
        error: 'invalid_request_object',
        errorDescription: 'request object alg does not match the registered request_object_signing_alg',
        redirectable: false,
      });
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  // UC-6 / D-20: the accepted algs are a setting.
  describe('requestObjectSigningAlgValuesSupported', () => {
    it('should accept an ES256 Request Object by default', async () => {
      const key = await es256Key('ro-es256-key');
      const { deps } = await dependenciesWithJwksUriClient({ published: [[key]] });

      const resolved = await resolveRequestObject(deps, paramsWith(await signEs256Jwt(CLAIMS, key)), client);

      expect(resolved.requestObjectClaims).toEqual(CLAIMS);
    });

    it('should reject an alg left out of requestObjectSigningAlgValuesSupported', async () => {
      const key = await es256Key('ro-es256-key');
      const { deps, fetch } = await dependenciesWithJwksUriClient({
        config: { requestObjectSigningAlgValuesSupported: ['RS256'] },
        published: [[key]],
      });

      await expect(resolveRequestObject(deps, paramsWith(await signEs256Jwt(CLAIMS, key)), client)).rejects.toMatchObject({
        error: 'invalid_request_object',
        errorDescription: 'unsupported request object signing alg: ES256',
      });
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  // UC-16 / D-14
  it('should reject a Request Object with a fixed message when the jwks_uri cannot be retrieved', async () => {
    const key = await rs256Key('ro-uri-key-1');
    const { deps, fetch } = await dependenciesWithJwksUriClient({ published: [] });
    fetch.mockImplementation(async () => new Response('not found', { status: 404 }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(resolveRequestObject(deps, paramsWith(await signRs256Jwt(CLAIMS, key)), client)).rejects.toMatchObject({
      error: 'invalid_request_object',
      errorDescription: 'the client jwks_uri could not be retrieved',
      redirectable: false,
    });
  });

  describe('Unsigned Request Objects', () => {
    // OIDC Core 1.0 §6.1: signed Request Objects only, by default (allowUnsignedRequestObject: false).
    it('should reject an unsigned Request Object by default', async () => {
      const { deps } = await dependenciesWithClient();

      await expect(resolveRequestObject(deps, paramsWith(unsignedJwt(CLAIMS)), client)).rejects.toMatchObject({
        error: 'invalid_request_object',
        errorDescription: 'unsigned request object (alg=none) is not supported',
      });
    });

    it('should accept an unsigned Request Object when allowUnsignedRequestObject is on', async () => {
      const { deps } = await dependenciesWithClient({ allowUnsignedRequestObject: true });
      const request = unsignedJwt(CLAIMS);

      const resolved = await resolveRequestObject(deps, paramsWith(request), client);

      expect(resolved).toEqual({
        effectiveParams: {
          client_id: 'ro-client',
          response_type: 'code',
          redirect_uri: REDIRECT_URI,
          scope: 'openid profile',
          state: 'ro-state',
          nonce: 'nonce-1',
          request,
        },
        requestObjectClaims: CLAIMS,
      });
    });
  });
});
