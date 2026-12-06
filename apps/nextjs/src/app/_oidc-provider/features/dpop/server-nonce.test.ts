import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context';
import { dpopKey, dpopProof } from '../../../../test-support/dpop';
import type { ProviderConfig } from '../../config';
import type { ResponseHeaders } from '../../endpoints/response';
import { clientCors, withCors } from '../../http';
import { assembledDependencies } from '../../provider';
import type { DpopNonceServer } from './nonce';
import {
  authorizationServerNonceOf,
  dpopNonceCheckedAtOf,
  provideDpopNonce,
  requireDpopNonce,
  requireRequestDpopNonce,
  resourceServerNonceOf,
  type DpopNonceDependencies,
} from './server-nonce';

/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW = 1_767_225_600;
/** The secret of the DPoP nonces of the tests (41 bytes). */
const NONCE_SECRET = 'dpop-nonce-secret-for-the-unit-tests-0001';
/** The random bytes 0x00 to 0x0b. */
const RANDOM = Uint8Array.from({ length: 12 }, (_, index) => index);

// The nonces below were computed apart from the code under test, with the HMAC
// of node:crypto and NONCE_SECRET, for the issuer https://op.example.com
// (TEST_ISSUER) and RANDOM (see nonce.test.ts).

/** The nonce the authorization server issues at NOW. */
const AUTHORIZATION_SERVER_NONCE_AT_NOW = 'AAAAAGlVuQAAAQIDBAUGBwgJCgs.qlRn_qjLCd4ScDSkutyR475dsXalwZpCxni6jPVshAI';
/** The nonce the authorization server issues 60 seconds before NOW. */
const AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO = 'AAAAAGlVuMQAAQIDBAUGBwgJCgs.z9HATkyo3RHRNhIFpb-38WNlO3824W5yAE6LTLDJu8Y';
/** The nonce the resource server issues at NOW. */
const RESOURCE_SERVER_NONCE_AT_NOW = 'AAAAAGlVuQAAAQIDBAUGBwgJCgs.qMJbK4hF-YMMuV93-YOisKgT890kG1mcLWrlBS0Hgvc';
/** The nonce the resource server issues 60 seconds before NOW. */
const RESOURCE_SERVER_NONCE_A_MINUTE_AGO = 'AAAAAGlVuMQAAQIDBAUGBwgJCgs.nqqlWQTffRmDCkTSydKKh-0jY-TTN63lEhXSRrjSmCU';

const TOKEN_URI = `${TEST_ISSUER}/token`;
const STALE_AT_AUTHORIZATION_SERVER = 'The DPoP proof nonce is not a nonce the authorization server recently provided';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Makes crypto.getRandomValues() fill its array with RANDOM. */
function fixRandomBytes(): void {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    (array as Uint8Array).set(RANDOM);
    return array;
  });
}

/** A proof for the token endpoint, signed by a new key, with the claims of overrides (a nonce, or none). */
async function tokenProof(overrides: Record<string, unknown> = {}): Promise<string> {
  return dpopProof(await dpopKey(), { htm: 'POST', htu: TOKEN_URI }, overrides);
}

/** The dependencies provider.ts assembles, with the secret of the DPoP nonces and the settings laid over the config. */
function dependenciesWith(settings: Partial<ProviderConfig> = {}, secret: string | undefined = NONCE_SECRET): DpopNonceDependencies {
  return { ...assembledDependencies, config: { ...assembledDependencies.config, ...settings }, dpopNonceSecret: secret };
}

/** A POST to the token endpoint with the headers. */
function requestWith(headers: Record<string, string>): Request {
  return new Request(TOKEN_URI, { method: 'POST', headers });
}

/** A GET of the UserInfo endpoint with a token in the DPoP scheme. */
function userInfoRequest(): Request {
  return new Request(`${TEST_ISSUER}/userinfo`, { headers: { Authorization: 'DPoP token-1' } });
}

/** The DPoP-Nonce header of the answer to request, as a Route Handler answers through withCors(). */
function dpopNonceOf(request: Request): string | null {
  return withCors(request, clientCors, new Response(null)).headers.get('DPoP-Nonce');
}

describe('authorizationServerNonceOf', () => {
  // RFC 9449 §8: the authorization server requires its nonce only where the settings say so.
  it('should name the authorization server when the settings require its nonce', () => {
    expect(authorizationServerNonceOf({ dpopNonceRequiredAtAuthorizationServer: true })).toBe('authorization-server');
  });

  // RFC 9449 §11.3: a server that provides no nonce requires none.
  it('should name no server when the settings require no nonce', () => {
    expect(authorizationServerNonceOf({ dpopNonceRequiredAtAuthorizationServer: false })).toBeUndefined();
  });
});

describe('resourceServerNonceOf', () => {
  // RFC 9449 §9: the protected resource requires its nonce only where the settings say so.
  it('should name the resource server when the settings require its nonce', () => {
    expect(resourceServerNonceOf({ dpopNonceRequiredAtResourceServer: true })).toBe('resource-server');
  });

  // RFC 9449 §11.3: a server that provides no nonce requires none.
  it('should name no server when the settings require no nonce', () => {
    expect(resourceServerNonceOf({ dpopNonceRequiredAtResourceServer: false })).toBeUndefined();
  });
});

describe('provideDpopNonce', () => {
  // RFC 9449 §8.2 / §9: the server supplies the nonce to use next in the DPoP-Nonce header of the response.
  it.each([
    ['resource-server', RESOURCE_SERVER_NONCE_AT_NOW],
    ['authorization-server', AUTHORIZATION_SERVER_NONCE_AT_NOW],
  ] as const)('should give the response the nonce the %s issues now', async (server: DpopNonceServer, nonceNow) => {
    const request = userInfoRequest();
    fixRandomBytes();

    await provideDpopNonce(dependenciesWith(), request, server);

    expect(dpopNonceOf(request)).toBe(nonceNow);
  });

  // RFC 9449 §8: there MUST NOT be more than one DPoP-Nonce header.
  it('should leave one DPoP-Nonce header, the last nonce it gave, when it gives a nonce twice', async () => {
    const deps = dependenciesWith();
    const request = userInfoRequest();
    fixRandomBytes();
    vi.setSystemTime((NOW - 60) * 1000);
    await provideDpopNonce(deps, request, 'resource-server');
    vi.setSystemTime(NOW * 1000);

    await provideDpopNonce(deps, request, 'resource-server');

    expect(dpopNonceOf(request)).toBe(RESOURCE_SERVER_NONCE_AT_NOW);
  });

  // RFC 2104 §3: a secret shorter than the output of the hash is a misconfiguration.
  it('should throw an Error for a secret of the dependencies shorter than 32 bytes, and give no nonce', async () => {
    const request = userInfoRequest();

    await expect(provideDpopNonce(dependenciesWith({}, 'a'.repeat(31)), request, 'resource-server')).rejects.toThrow(
      'The secret of the DPoP nonces must be at least 32 bytes long',
    );
    expect(dpopNonceOf(request)).toBeNull();
  });
});

describe('requireDpopNonce', () => {
  // RFC 9449 §8 / §8.2: the server provides the nonce to use next, and accepts one it recently provided.
  it.each([
    ['authorization-server', AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO, AUTHORIZATION_SERVER_NONCE_AT_NOW],
    ['resource-server', RESOURCE_SERVER_NONCE_A_MINUTE_AGO, RESOURCE_SERVER_NONCE_AT_NOW],
  ] as const)(
    'should accept a proof with a nonce the %s issued a minute ago, and give the response the nonce it issues now',
    async (server: DpopNonceServer, recentNonce, nonceNow) => {
      const proof = await tokenProof({ nonce: recentNonce });
      const responseHeaders: ResponseHeaders = {};
      fixRandomBytes();

      await expect(requireDpopNonce(dependenciesWith(), proof, server, responseHeaders)).resolves.toBe(NOW);
      expect(responseHeaders).toEqual({ 'DPoP-Nonce': nonceNow });
    },
  );

  // RFC 9449 §8 Figure 20 / §11.3: a proof without a nonce is rejected, and the response tells the nonce to use.
  it('should ask for a nonce when the proof has none, and still give the response the nonce to use', async () => {
    const proof = await tokenProof();
    const responseHeaders: ResponseHeaders = {};
    fixRandomBytes();

    await expect(requireDpopNonce(dependenciesWith(), proof, 'authorization-server', responseHeaders)).rejects.toMatchObject({
      error: 'use_dpop_nonce',
      errorDescription: 'Authorization server requires nonce in DPoP proof',
    });
    expect(responseHeaders).toEqual({ 'DPoP-Nonce': AUTHORIZATION_SERVER_NONCE_AT_NOW });
  });

  // RFC 9449 §8: the server keeps a window of recent nonces, dpopNonceLifetimeSeconds long.
  it.each([
    ['accept', 60, undefined],
    ['reject', 59, STALE_AT_AUTHORIZATION_SERVER],
  ])('should %s a nonce issued 60 seconds ago when dpopNonceLifetimeSeconds is %i', async (_outcome, lifetime, rejection) => {
    const deps = dependenciesWith({ dpopNonceLifetimeSeconds: lifetime });
    const proof = await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO });

    const outcome = await requireDpopNonce(deps, proof, 'authorization-server', {}).then(
      () => undefined,
      (error: { errorDescription: string }) => error.errorDescription,
    );

    expect(outcome).toBe(rejection);
  });

  // RFC 9449 §9: the nonces of the authorization server and of the resource server are not the same.
  it('should reject the nonce of the resource server at the authorization server', async () => {
    const proof = await tokenProof({ nonce: RESOURCE_SERVER_NONCE_AT_NOW });

    await expect(requireDpopNonce(dependenciesWith(), proof, 'authorization-server', {})).rejects.toMatchObject({
      error: 'use_dpop_nonce',
      errorDescription: STALE_AT_AUTHORIZATION_SERVER,
    });
  });

  it('should reject a nonce made with another secret than the one of the dependencies', async () => {
    const deps = dependenciesWith({}, 'another-dpop-nonce-secret-of-the-tests');
    const proof = await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_AT_NOW });

    await expect(requireDpopNonce(deps, proof, 'authorization-server', {})).rejects.toMatchObject({
      error: 'use_dpop_nonce',
      errorDescription: STALE_AT_AUTHORIZATION_SERVER,
    });
  });

  // A request that does not use DPoP is given no nonce and asked for none.
  it.each([
    ['null', null],
    ['undefined', undefined],
  ])('should do nothing for a request without a DPoP header (%s)', async (_name, dpopHeader) => {
    const responseHeaders: ResponseHeaders = {};

    await expect(requireDpopNonce(dependenciesWith(), dpopHeader, 'authorization-server', responseHeaders)).resolves.toBeUndefined();
    expect(responseHeaders).toEqual({});
  });

  // RFC 9449 §4.3: not more than one DPoP header.
  it('should reject two DPoP headers without giving a nonce', async () => {
    const responseHeaders: ResponseHeaders = {};

    await expect(
      requireDpopNonce(dependenciesWith(), `${await tokenProof()}, ${await tokenProof()}`, 'authorization-server', responseHeaders),
    ).rejects.toMatchObject({
      error: 'invalid_dpop_proof',
      errorDescription: 'More than one DPoP header is not allowed',
    });
    expect(responseHeaders).toEqual({});
  });

  // RFC 9449 §4.3: the nonce is read from a proof that is a single well-formed JWT.
  it('should reject a DPoP header that is not a JWT, and give the response the nonce to use', async () => {
    const responseHeaders: ResponseHeaders = {};
    fixRandomBytes();

    await expect(requireDpopNonce(dependenciesWith(), 'not-a-jwt', 'authorization-server', responseHeaders)).rejects.toMatchObject({
      error: 'invalid_dpop_proof',
      errorDescription: 'The DPoP proof is not a JWS in the compact serialization',
    });
    expect(responseHeaders).toEqual({ 'DPoP-Nonce': AUTHORIZATION_SERVER_NONCE_AT_NOW });
  });

  // RFC 2104 §3: a secret shorter than the output of the hash is a misconfiguration.
  it('should throw an Error for a secret of the dependencies shorter than 32 bytes, and give no nonce', async () => {
    const responseHeaders: ResponseHeaders = {};

    await expect(requireDpopNonce(dependenciesWith({}, 'a'.repeat(31)), await tokenProof(), 'authorization-server', responseHeaders)).rejects.toThrow(
      'The secret of the DPoP nonces must be at least 32 bytes long',
    );
    expect(responseHeaders).toEqual({});
  });

  // The proof check after client authentication checks the nonce at the second requireDpopNonce() accepted it.
  it('should give each request the second its own nonce was accepted at', async () => {
    const deps = dependenciesWith();
    const first = await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO });
    const second = await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO });

    const firstCheckedAt = await requireDpopNonce(deps, first, 'authorization-server', {});
    vi.setSystemTime((NOW + 5) * 1000);
    const secondCheckedAt = await requireDpopNonce(deps, second, 'authorization-server', {});

    expect([firstCheckedAt, secondCheckedAt]).toEqual([NOW, NOW + 5]);
  });
});

describe('requireRequestDpopNonce', () => {
  // RFC 9449 §8.2: the Route Handler answers with the nonce to use next.
  it('should accept a proof with a recent nonce, give the answer the nonce issued now and keep the second it was accepted at', async () => {
    const request = requestWith({ DPoP: await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO }) });
    fixRandomBytes();

    await expect(requireRequestDpopNonce(dependenciesWith(), request, 'authorization-server')).resolves.toBeUndefined();
    expect([dpopNonceOf(request), dpopNonceCheckedAtOf(request)]).toEqual([AUTHORIZATION_SERVER_NONCE_AT_NOW, NOW]);
  });

  // RFC 9449 §8 Figure 20: the rejection carries the nonce to use too.
  it('should give the answer the nonce to use when it rejects a proof without a nonce', async () => {
    const request = requestWith({ DPoP: await tokenProof() });
    fixRandomBytes();

    await expect(requireRequestDpopNonce(dependenciesWith(), request, 'authorization-server')).rejects.toMatchObject({
      error: 'use_dpop_nonce',
      errorDescription: 'Authorization server requires nonce in DPoP proof',
    });
    expect([dpopNonceOf(request), dpopNonceCheckedAtOf(request)]).toEqual([AUTHORIZATION_SERVER_NONCE_AT_NOW, undefined]);
  });

  it('should do nothing for a request without a DPoP header', async () => {
    const request = requestWith({});

    await expect(requireRequestDpopNonce(dependenciesWith(), request, 'authorization-server')).resolves.toBeUndefined();
    expect([dpopNonceOf(request), dpopNonceCheckedAtOf(request)]).toEqual([null, undefined]);
  });

  // RFC 9449 §4.3: not more than one DPoP header.
  it('should reject two DPoP headers without giving a nonce', async () => {
    const request = requestWith({ DPoP: `${await tokenProof()}, ${await tokenProof()}` });

    await expect(requireRequestDpopNonce(dependenciesWith(), request, 'authorization-server')).rejects.toMatchObject({
      error: 'invalid_dpop_proof',
      errorDescription: 'More than one DPoP header is not allowed',
    });
    expect(dpopNonceOf(request)).toBeNull();
  });

  // RFC 2104 §3: a secret shorter than the output of the hash is a misconfiguration.
  it('should throw an Error for a secret of the dependencies shorter than 32 bytes, and give no nonce', async () => {
    const request = requestWith({ DPoP: await tokenProof() });

    await expect(requireRequestDpopNonce(dependenciesWith({}, 'a'.repeat(31)), request, 'authorization-server')).rejects.toThrow(
      'The secret of the DPoP nonces must be at least 32 bytes long',
    );
    expect(dpopNonceOf(request)).toBeNull();
  });
});

describe('dpopNonceCheckedAtOf', () => {
  // The proof check after client authentication checks the nonce at the second requireRequestDpopNonce() accepted it.
  it('should give the second requireRequestDpopNonce() accepted the nonce of the request at, later too', async () => {
    const request = requestWith({ DPoP: await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO }) });
    await requireRequestDpopNonce(dependenciesWith(), request, 'authorization-server');
    vi.setSystemTime((NOW + 5) * 1000);

    expect(dpopNonceCheckedAtOf(request)).toBe(NOW);
  });

  it.each([
    ['without a DPoP header', async () => ({})],
    ['whose proof has no nonce', async () => ({ DPoP: await tokenProof() })],
  ])('should give nothing for a request %s, whose nonce requireRequestDpopNonce() did not accept', async (_name, headersOf) => {
    const request = requestWith(await headersOf());
    await requireRequestDpopNonce(dependenciesWith(), request, 'authorization-server').catch(() => undefined);

    expect(dpopNonceCheckedAtOf(request)).toBeUndefined();
  });

  it('should give nothing before requireRequestDpopNonce() has checked the request', async () => {
    const request = requestWith({ DPoP: await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_AT_NOW }) });

    expect(dpopNonceCheckedAtOf(request)).toBeUndefined();
  });

  // The second is kept for each request: another request with a nonce accepted later has its own.
  it('should give each request the second its own nonce was accepted at', async () => {
    const deps = dependenciesWith();
    const first = requestWith({ DPoP: await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO }) });
    const second = requestWith({ DPoP: await tokenProof({ nonce: AUTHORIZATION_SERVER_NONCE_A_MINUTE_AGO }) });
    await requireRequestDpopNonce(deps, first, 'authorization-server');
    vi.setSystemTime((NOW + 5) * 1000);
    await requireRequestDpopNonce(deps, second, 'authorization-server');

    expect([dpopNonceCheckedAtOf(first), dpopNonceCheckedAtOf(second)]).toEqual([NOW, NOW + 5]);
  });
});
