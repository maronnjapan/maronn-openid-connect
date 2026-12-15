import type { IntrospectionResponse, SigningKey } from '@maronn-openid-connect/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context.js';
import { decodeJwt, es256Key, verifyRs256Jwt } from '../../../../test-support/feature-endpoints.js';
import { rs256Key } from '../../../../test-support/keys.js';
import { createProviderConfig } from '../../../config.js';
import { signIntrospectionResponse } from './sign-response.js';

/** 2026-01-01T00:00:00Z in Unix seconds. */
const NOW = 1767225600;
const JWT_MEDIA_TYPE = 'application/token-introspection+jwt';

const ACTIVE: IntrospectionResponse = {
  active: true,
  scope: 'openid',
  client_id: 'client-1',
  token_type: 'Bearer',
  sub: 'user-1',
  exp: NOW + 600,
  aud: ['resource-server'],
};

/** The dependencies of the step: the settings of the test issuer, and the given signing keys or the RS256 test key. */
async function dependencies(signingKeys?: SigningKey[]) {
  return {
    config: createProviderConfig({ issuer: TEST_ISSUER }),
    signingKeys: signingKeys ?? [await rs256Key()],
  };
}

describe('signIntrospectionResponse', () => {
  it('should sign an inactive response with the configured ES256 key without leaking claims', async () => {
    const deps = await dependencies([await rs256Key(), await es256Key()]);
    deps.config.introspectionSigningAlg = 'ES256';
    const response = await signIntrospectionResponse(deps, JWT_MEDIA_TYPE, { active: false }, 'client-1');
    expect(decodeJwt(response?.text ?? '')).toMatchObject({
      header: { typ: 'token-introspection+jwt', alg: 'ES256' },
      payload: { token_introspection: { active: false }, aud: 'client-1' },
    });
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW * 1000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // RFC 9701 §4: only the explicit media type asks for a JWT; RFC 7662 JSON stays the default.
  describe('Requests Without the JWT Media Type', () => {
    it('should leave a request without an Accept header to the JSON response', async () => {
      expect(await signIntrospectionResponse(await dependencies(), null, ACTIVE, 'client-1')).toBeUndefined();
    });

    it('should leave a request that accepts application/json to the JSON response', async () => {
      const deps = await dependencies();

      expect(await signIntrospectionResponse(deps, 'application/json', ACTIVE, 'client-1')).toBeUndefined();
    });

    it('should leave a request that accepts any media type to the JSON response', async () => {
      const deps = await dependencies();

      expect(await signIntrospectionResponse(deps, '*/*', ACTIVE, 'client-1')).toBeUndefined();
    });
  });

  describe('Signed Responses', () => {
    // RFC 9701 §5: typ token-introspection+jwt, iss / aud / iat, and the RFC 7662
    // members inside token_introspection.
    it('should answer a signed JWT under its media type for the token client', async () => {
      const signingKey = await rs256Key();
      const deps = await dependencies();

      const response = await signIntrospectionResponse(deps, JWT_MEDIA_TYPE, ACTIVE, 'client-1');
      const jwt = response?.text ?? '';

      expect(response?.status).toBe(200);
      expect(response?.headers).toMatchObject({ 'Content-Type': JWT_MEDIA_TYPE, 'Cache-Control': 'no-store' });
      expect(decodeJwt(jwt)).toEqual({
        header: { typ: 'token-introspection+jwt', alg: 'RS256', kid: 'test-rs256-key' },
        payload: { iss: TEST_ISSUER, aud: 'client-1', iat: NOW, token_introspection: ACTIVE },
      });
      expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
    });

    it('should keep the active response for a caller listed in the token aud', async () => {
      const deps = await dependencies();

      const response = await signIntrospectionResponse(
        deps,
        `application/json, ${JWT_MEDIA_TYPE};q=0.9`,
        ACTIVE,
        'resource-server',
      );

      expect(decodeJwt(response?.text ?? '').payload).toEqual({
        iss: TEST_ISSUER,
        aud: 'resource-server',
        iat: NOW,
        token_introspection: ACTIVE,
      });
    });

    // RFC 9701 §5: a token not meant for the caller is reported { active: false }.
    it('should sign { active: false } for a caller that is neither the token client nor in its aud', async () => {
      const deps = await dependencies();

      const response = await signIntrospectionResponse(deps, JWT_MEDIA_TYPE, ACTIVE, 'other-server');

      expect(decodeJwt(response?.text ?? '').payload).toEqual({
        iss: TEST_ISSUER,
        aud: 'other-server',
        iat: NOW,
        token_introspection: { active: false },
      });
    });
  });

  // RFC 9701 §6: RS256, picked by alg from the key set.
  describe('Signing Key', () => {
    it('should sign with the RS256 key when an ES256 key comes first', async () => {
      const signingKey = await rs256Key();
      const deps = await dependencies([await es256Key(), signingKey]);

      const jwt = (await signIntrospectionResponse(deps, JWT_MEDIA_TYPE, ACTIVE, 'client-1'))?.text ?? '';

      expect(decodeJwt(jwt).header).toEqual({ typ: 'token-introspection+jwt', alg: 'RS256', kid: 'test-rs256-key' });
      expect(await verifyRs256Jwt(jwt, signingKey.publicJwk)).toBe(true);
    });

    it('should throw when no RS256 key is registered', async () => {
      const deps = await dependencies([await es256Key()]);

      await expect(signIntrospectionResponse(deps, JWT_MEDIA_TYPE, ACTIVE, 'client-1')).rejects.toThrow(
        'No signing key registered for alg "RS256"',
      );
    });
  });
});
