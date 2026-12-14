import { jarmConfig } from './config.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../test-support/context.js';
import { locationOf } from '../../../test-support/authorize.js';
import { decodeJwt, es256Key, verifyRs256Jwt } from '../../../test-support/feature-endpoints.js';
import { rs256Key } from '../../../test-support/keys.js';
import { jarmResponseMode, jarmResponseModeHandler, selectJarmSigningKey } from './response-mode.js';

const REDIRECT_URI = 'https://rp.example.com/callback';
/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW_SECONDS = 1767225600;

function freezeTime() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW_SECONDS * 1000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/** The response JWT of a redirect URL (JARM §2.3.1). */
function responseOf(location: string): string {
  return new URL(location).searchParams.get('response') ?? '';
}

describe('jarmResponseMode', () => {
  it('should use the configured ES256 key for denial and preserve the registered query', async () => {
    jarmConfig.signingAlg = 'ES256';
    try {
      const signingKey = selectJarmSigningKey({ signingKeys: [await rs256Key(), await es256Key()] });
      const mode = jarmResponseMode({ issuer: TEST_ISSUER, clientId: 'client-1', signingKey });
      const location = locationOf(await mode.respond(REDIRECT_URI + '?x=a%20b', { error: 'access_denied' }));
      expect(location).toContain('?x=a%20b&response=');
      expect(decodeJwt(responseOf(location))).toMatchObject({ header: { alg: 'ES256' }, payload: { error: 'access_denied' } });
    } finally {
      jarmConfig.signingAlg = 'RS256';
    }
  });

  freezeTime();

  it('should be named query.jwt', async () => {
    const mode = jarmResponseMode({ issuer: TEST_ISSUER, clientId: 'client-1', signingKey: await rs256Key() });

    expect(mode.name).toBe('query.jwt');
  });

  // JARM §2.3.1: the only parameter added to the redirect URI is response.
  it('should add the response parameter as the only parameter of the redirect URI', async () => {
    const mode = jarmResponseMode({ issuer: TEST_ISSUER, clientId: 'client-1', signingKey: await rs256Key() });

    const redirectResponse = await mode.respond(`${REDIRECT_URI}?tenant=a`, { code: 'code-1', state: 'state-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const location = new URL(locationOf(redirectResponse));

    expect(`${location.origin}${location.pathname}`).toBe(REDIRECT_URI);
    expect([...location.searchParams.keys()]).toEqual(['tenant', 'response']);
  });

  // JARM §2.1 / §3: iss, aud and exp (60 seconds, jarmConfig) beside the
  // response parameters, signed with RS256.
  it('should sign the parameters with iss, aud and exp into an RS256 JWT', async () => {
    const signingKey = await rs256Key();
    const mode = jarmResponseMode({ issuer: TEST_ISSUER, clientId: 'client-1', signingKey });

    const redirectResponse = await mode.respond(REDIRECT_URI, { code: 'code-1', state: 'state-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const jwt = responseOf(locationOf(redirectResponse));

    expect(decodeJwt(jwt)).toEqual({
      header: { alg: 'RS256', kid: 'test-rs256-key' },
      payload: { code: 'code-1', state: 'state-1', iss: TEST_ISSUER, aud: 'client-1', exp: NOW_SECONDS + 60 },
    });
    expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
  });

  // JARM §2.1: a request without state gets a response JWT without the state claim.
  it('should leave out a parameter whose value is undefined', async () => {
    const mode = jarmResponseMode({ issuer: TEST_ISSUER, clientId: 'client-1', signingKey: await rs256Key() });

    const redirectResponse = await mode.respond(REDIRECT_URI, { error: 'access_denied', state: undefined });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const jwt = responseOf(locationOf(redirectResponse));

    expect(decodeJwt(jwt).payload).toEqual({
      error: 'access_denied',
      iss: TEST_ISSUER,
      aud: 'client-1',
      exp: NOW_SECONDS + 60,
    });
  });
});

describe('selectJarmSigningKey', () => {
  // JARM §3: the response JWT is RS256, whichever key comes first in the set.
  it('should pick the RS256 key when an ES256 key comes first', async () => {
    const rs256 = await rs256Key();
    const deps = { signingKeys: [await es256Key(), rs256] };

    expect(selectJarmSigningKey(deps)).toBe(rs256);
  });

  it('should throw when no RS256 key is registered', async () => {
    const deps = { signingKeys: [await es256Key()] };

    expect(() => selectJarmSigningKey(deps)).toThrow('No signing key registered for alg "RS256"');
  });

  it('should throw when there is no signing key', () => {
    expect(() => selectJarmSigningKey({ signingKeys: [] })).toThrow('No signing keys available');
  });
});

describe('jarmResponseModeHandler', () => {
  freezeTime();

  it('should restore the response mode named query.jwt', () => {
    expect(jarmResponseModeHandler.names).toEqual(['query.jwt']);
  });

  // JARM §2.3: /consent answers in the mode the stored transaction asked for.
  it('should restore a mode that signs for the stored client and issuer', async () => {
    const { deps, signingKey } = await providerDependencies();

    const mode = jarmResponseModeHandler.restore(deps, {
      name: 'query.jwt',
      clientId: 'stored-client',
      issuer: 'https://issuer.example.com',
    });
    const redirectResponse = await mode.respond(REDIRECT_URI, { code: 'code-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const jwt = responseOf(locationOf(redirectResponse));

    expect(mode.name).toBe('query.jwt');
    expect(decodeJwt(jwt).payload).toEqual({
      code: 'code-1',
      iss: 'https://issuer.example.com',
      aud: 'stored-client',
      exp: NOW_SECONDS + 60,
    });
    expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
  });
});
