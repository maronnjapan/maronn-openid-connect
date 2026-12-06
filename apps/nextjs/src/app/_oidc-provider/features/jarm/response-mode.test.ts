import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/dependencies';
import { decodeJwt, verifyRs256Jwt } from '../../../../test-support/jwt';
import { es256Key, rs256Key } from '../../../../test-support/keys';
import { locationOf } from '../../../../test-support/responses';
import { jarmResponseMode, jarmResponseModeHandler, selectJarmSigningKey } from './response-mode';

const ISSUER = 'https://op.example.com';
const REDIRECT_URI = 'https://rp.example.com/callback';
/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW_SECONDS = 1767225600;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW_SECONDS * 1000);
});

afterEach(() => {
  vi.useRealTimers();
});

/** The response JWT of a redirect URL (JARM §2.3.1). */
function responseOf(location: string): string {
  return new URL(location).searchParams.get('response') ?? '';
}

describe('jarmResponseMode', () => {
  it('should be named query.jwt', async () => {
    const mode = jarmResponseMode({ issuer: ISSUER, clientId: 'client-1', signingKey: await rs256Key() });

    expect(mode.name).toBe('query.jwt');
  });

  // JARM §2.3.1: the only parameter added to the redirect URI is response.
  it('should add the response parameter as the only parameter of the redirect URI', async () => {
    const mode = jarmResponseMode({ issuer: ISSUER, clientId: 'client-1', signingKey: await rs256Key() });

    const redirectResponse = await mode.respond(`${REDIRECT_URI}?tenant=a`, { code: 'code-1', state: 'state-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const location = new URL(locationOf(redirectResponse));

    expect(`${location.origin}${location.pathname}`).toBe(REDIRECT_URI);
    expect([...location.searchParams.keys()]).toEqual(['tenant', 'response']);
  });

  // JARM §2.1 / §3: iss, aud and exp (60 seconds, jarmConfig) beside the
  // response parameters, signed with RS256.
  it('should put a JWT of the parameters with iss, aud and exp, signed with RS256, in the response parameter', async () => {
    const signingKey = await rs256Key();
    const mode = jarmResponseMode({ issuer: ISSUER, clientId: 'client-1', signingKey });

    const redirectResponse = await mode.respond(REDIRECT_URI, { code: 'code-1', state: 'state-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const jwt = responseOf(locationOf(redirectResponse));

    expect(decodeJwt(jwt)).toEqual({
      header: { alg: 'RS256', kid: 'test-rs256-key' },
      payload: { code: 'code-1', state: 'state-1', iss: ISSUER, aud: 'client-1', exp: NOW_SECONDS + 60 },
    });
    expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
  });

  // JARM §2.1: a request without state gets a response JWT without the state claim.
  it('should leave out a parameter whose value is undefined', async () => {
    const mode = jarmResponseMode({ issuer: ISSUER, clientId: 'client-1', signingKey: await rs256Key() });

    const redirectResponse = await mode.respond(REDIRECT_URI, { error: 'access_denied', state: undefined });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const jwt = responseOf(locationOf(redirectResponse));

    expect(decodeJwt(jwt).payload).toEqual({ error: 'access_denied', iss: ISSUER, aud: 'client-1', exp: NOW_SECONDS + 60 });
  });
});

describe('selectJarmSigningKey', () => {
  // JARM §3: the response JWT is RS256, whichever key comes first in the set.
  it('should pick the RS256 key of the general keys when an ES256 key comes first', async () => {
    const rs256 = await rs256Key();

    expect(selectJarmSigningKey({ signingKeys: [await es256Key(), rs256] })).toBe(rs256);
  });

  it('should throw when no RS256 key is registered', async () => {
    const signingKeys = [await es256Key()];

    expect(() => selectJarmSigningKey({ signingKeys })).toThrow(
      'No signing key registered for alg "RS256"',
    );
  });
});

describe('jarmResponseModeHandler', () => {
  it('should restore the response mode named query.jwt', () => {
    expect(jarmResponseModeHandler.names).toEqual(['query.jwt']);
  });

  // JARM §2.3: /consent answers in the mode the stored transaction asked for.
  it('should restore a mode that signs for the stored client and issuer with the RS256 key of the dependencies', async () => {
    const signingKey = await rs256Key('jarm-restore-key');
    const deps = await providerDependencies({ signingKeys: [await es256Key(), signingKey] });

    const mode = jarmResponseModeHandler.restore(deps, {
      name: 'query.jwt',
      clientId: 'stored-client',
      issuer: 'https://issuer.example.com',
    });
    const redirectResponse = await mode.respond(REDIRECT_URI, { code: 'code-1' });
    expect(redirectResponse).toMatchObject({ method: 'redirect', location: expect.any(String) });
    const jwt = responseOf(locationOf(redirectResponse));

    expect(mode.name).toBe('query.jwt');
    expect(decodeJwt(jwt)).toEqual({
      header: { alg: 'RS256', kid: 'jarm-restore-key' },
      payload: { code: 'code-1', iss: 'https://issuer.example.com', aud: 'stored-client', exp: NOW_SECONDS + 60 },
    });
    expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
  });

  // JARM §3: no response is signed with a key the client cannot verify it with.
  it('should throw when the dependencies have no RS256 key', async () => {
    const deps = await providerDependencies({ signingKeys: [await es256Key()] });

    expect(() => jarmResponseModeHandler.restore(deps, { name: 'query.jwt', clientId: 'stored-client', issuer: ISSUER })).toThrow(
      'No signing key registered for alg "RS256"',
    );
  });
});
