/**
 * core の `id-token.test.ts` から、`./id-token.ts` に写した `validateIdTokenHint()` のテストを写した。
 *
 * core の `generateIdToken()` と `exportPublicJwk()` は写していないので、ID トークンと JWK は、
 * テスト用の `signTestIdToken()` と `exportTestPublicJwk()`（`./test-helpers.ts`）で作る。
 * core のこれらのテストを直したときは、ここも同じように直すかを確かめる。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { validateIdTokenHint, IdTokenHintError } from './id-token.js';
import type { JwkSet } from './jwks.js';
import { exportTestPublicJwk, signTestIdToken } from './test-helpers.js';

// Helper functions to generate test keys
async function generateRsaKeyPair(hash: 'SHA-256' | 'SHA-384' | 'SHA-512' = 'SHA-256') {
  return crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash },
    true,
    ['sign', 'verify']
  );
}

// OIDC Core 1.0 §3.1.2.1: when id_token_hint is present, the OP MUST validate
// signature, iss, aud, and exp before trusting the sub.
describe('validateIdTokenHint', () => {
  let rsaKeyPair: CryptoKeyPair;
  let otherRsaKeyPair: CryptoKeyPair;
  let jwks: JwkSet;
  const issuer = 'https://op.example.com';
  const clientId = 'client-hint';
  const keyId = 'op-key-1';

  beforeAll(async () => {
    rsaKeyPair = await generateRsaKeyPair();
    otherRsaKeyPair = await generateRsaKeyPair();
    const publicJwk = await exportTestPublicJwk(rsaKeyPair.publicKey, keyId);
    jwks = { keys: [publicJwk] };
  });

  async function issueHint(
    overrides: Record<string, unknown> = {},
    signKey: CryptoKey = rsaKeyPair.privateKey,
    headerKid: string | undefined = keyId,
  ): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return signTestIdToken({
      payload: {
        iss: issuer,
        sub: 'user-42',
        aud: clientId,
        exp: now + 3600,
        iat: now,
        ...overrides,
      },
      privateKey: signKey,
      keyId: headerKid,
    });
  }

  it('should return the payload including sub when the hint is valid', async () => {
    const hint = await issueHint();
    const result = await validateIdTokenHint(hint, {
      expectedIss: issuer,
      expectedAud: clientId,
      jwks,
    });
    expect(result.sub).toBe('user-42');
    expect(result.iss).toBe(issuer);
  });

  it('should reject an expired hint', async () => {
    const now = Math.floor(Date.now() / 1000);
    // Build manually with -3600 exp, as the core test does (core's generateIdToken refuses past-exp tokens)
    const headerB64 = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: keyId }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const payloadB64 = btoa(
      JSON.stringify({
        iss: issuer,
        sub: 'user-42',
        aud: clientId,
        exp: now - 3600,
        iat: now - 7200,
      }),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const signingInput = `${headerB64}.${payloadB64}`;
    const sigBuf = await crypto.subtle.sign(
      { name: 'RSASSA-PKCS1-v1_5' },
      rsaKeyPair.privateKey,
      new TextEncoder().encode(signingInput),
    );
    const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sigBuf)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const expiredHint = `${signingInput}.${sigB64}`;

    await expect(
      validateIdTokenHint(expiredHint, { expectedIss: issuer, expectedAud: clientId, jwks }),
    ).rejects.toBeInstanceOf(IdTokenHintError);
  });

  it('should reject when iss does not match', async () => {
    const hint = await issueHint({ iss: 'https://other.example.com' });
    await expect(
      validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
    ).rejects.toBeInstanceOf(IdTokenHintError);
  });

  it('should reject when signature is invalid (signed by another key)', async () => {
    // Sign with a key not in the jwks → no verifying key matches.
    const hint = await issueHint({}, otherRsaKeyPair.privateKey, undefined);
    await expect(
      validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
    ).rejects.toBeInstanceOf(IdTokenHintError);
  });

  it('should reject when JWT structure is malformed', async () => {
    await expect(
      validateIdTokenHint('not.a.jwt', { expectedIss: issuer, expectedAud: clientId, jwks }),
    ).rejects.toBeInstanceOf(IdTokenHintError);
  });

  // OIDC Core 1.0 §3.1.2.6: prompt=none + invalid id_token_hint → login_required.
  // The error type carries this so the caller can map it to the AS error code.
  it('should expose login_required code on the thrown error', async () => {
    const hint = await issueHint({ aud: 'other-client' });
    try {
      await validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks });
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(IdTokenHintError);
      expect((err as IdTokenHintError).error).toBe('login_required');
    }
  });

  // Build the hint manually, as the core test does (core's generateIdToken refuses payloads
  // that omit iat), to exercise the "missing iat" path inside validateIdTokenHint.
  async function issueRawHint(claims: Record<string, unknown>): Promise<string> {
    const headerB64 = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: keyId }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const payloadB64 = btoa(JSON.stringify(claims))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const signingInput = `${headerB64}.${payloadB64}`;
    const sigBuf = await crypto.subtle.sign(
      { name: 'RSASSA-PKCS1-v1_5' },
      rsaKeyPair.privateKey,
      new TextEncoder().encode(signingInput),
    );
    const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sigBuf)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `${signingInput}.${sigB64}`;
  }

  // RFC 8725 §3.8 / RFC 7519 §4.1.6: reject a forged hint whose iat is implausibly
  // in the future, beyond the allowed clock skew leeway.
  it('should reject when iat is in the future beyond the leeway', async () => {
    const now = Math.floor(Date.now() / 1000);
    const hint = await issueHint({ iat: now + 120 }); // 120s > default 60s leeway
    await expect(
      validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
    ).rejects.toThrow('id_token_hint iat is in the future');
  });

  it('should reject when iat claim is missing', async () => {
    const now = Math.floor(Date.now() / 1000);
    const hint = await issueRawHint({
      iss: issuer,
      sub: 'user-42',
      aud: clientId,
      exp: now + 3600,
      // iat intentionally omitted
    });
    await expect(
      validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
    ).rejects.toThrow('id_token_hint is missing iat claim');
  });

  it('should accept a future iat within an overridden larger clock skew tolerance', async () => {
    const now = Math.floor(Date.now() / 1000);
    const hint = await issueHint({ iat: now + 120 });
    // Default leeway (60s) would reject this; widening to 300s accepts it.
    const result = await validateIdTokenHint(
      hint,
      { expectedIss: issuer, expectedAud: clientId, jwks },
      { clockSkewToleranceSec: 300 },
    );
    expect(result.sub).toBe('user-42');
  });

  // RFC 8725 §3.1 / OIDC Core §16.18: reject id_token_hint whose JOSE header carries
  // external key-source fields (jku/x5u/jwk/x5c). The OP only uses pre-registered JWKS,
  // so these must be refused to close SSRF / key-substitution / cross-JWT confusion paths.
  describe('external key-source header rejection (RFC 8725 §3.1)', () => {
    async function issueHintWithHeader(
      header: Record<string, unknown>,
    ): Promise<string> {
      const now = Math.floor(Date.now() / 1000);
      const headerB64 = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: keyId, ...header }))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      const payloadB64 = btoa(
        JSON.stringify({ iss: issuer, sub: 'user-42', aud: clientId, exp: now + 3600, iat: now }),
      )
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      const signingInput = `${headerB64}.${payloadB64}`;
      const sigBuf = await crypto.subtle.sign(
        { name: 'RSASSA-PKCS1-v1_5' },
        rsaKeyPair.privateKey,
        new TextEncoder().encode(signingInput),
      );
      const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sigBuf)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      return `${signingInput}.${sigB64}`;
    }

    it('should reject a hint whose header contains jku', async () => {
      const hint = await issueHintWithHeader({ jku: 'https://evil.example.com/jwks.json' });
      await expect(
        validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
      ).rejects.toThrow('id_token_hint JOSE header contains unsupported field: jku');
    });

    it('should reject a hint whose header contains x5u', async () => {
      const hint = await issueHintWithHeader({ x5u: 'https://evil.example.com/cert.pem' });
      await expect(
        validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
      ).rejects.toThrow('id_token_hint JOSE header contains unsupported field: x5u');
    });

    it('should reject a hint whose header contains an embedded jwk', async () => {
      const hint = await issueHintWithHeader({ jwk: { kty: 'RSA', n: 'AQAB', e: 'AQAB' } });
      await expect(
        validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
      ).rejects.toThrow('id_token_hint JOSE header contains unsupported field: jwk');
    });

    it('should reject a hint whose header contains x5c', async () => {
      const hint = await issueHintWithHeader({ x5c: ['MIIB...'] });
      await expect(
        validateIdTokenHint(hint, { expectedIss: issuer, expectedAud: clientId, jwks }),
      ).rejects.toThrow('id_token_hint JOSE header contains unsupported field: x5c');
    });
  });
});
