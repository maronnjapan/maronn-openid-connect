/**
 * core の `crypto-utils.test.ts` から、`./crypto-utils.ts` に写した関数のテストを写した。
 *
 * core の `sign()` は写していないので、署名はテスト用の `signTestData()`（`./test-helpers.ts`）で作る。
 * core のこれらのテストを直したときは、ここも同じように直すかを確かめる。
 */
import { describe, it, expect } from 'vitest';
import {
  stringToArrayBuffer,
  arrayBufferToBase64Url,
  base64UrlToArrayBuffer,
  base64UrlToArrayBufferStrict,
  verify,
  extractAlgorithmParamsFromJwk,
  generateRandomString,
  rsaModulusBitLength,
  resolveJwkSigningAlg,
  importJwkForJwsVerification,
} from './crypto-utils.js';
import { signTestData } from './test-helpers.js';

describe('stringToArrayBuffer', () => {
  it('should convert a string to ArrayBuffer', () => {
    const result = stringToArrayBuffer('hello');
    expect(result).toBeInstanceOf(ArrayBuffer);
    expect(result.byteLength).toEqual(5);
  });

  it('should handle UTF-8 characters correctly', () => {
    const result = stringToArrayBuffer('こんにちは');
    expect(result).toBeInstanceOf(ArrayBuffer);
    // 3 bytes per Japanese character in UTF-8
    expect(result.byteLength).toEqual(15);
  });

  it('should handle empty string', () => {
    const result = stringToArrayBuffer('');
    expect(result).toBeInstanceOf(ArrayBuffer);
    expect(result.byteLength).toEqual(0);
  });
});

describe('arrayBufferToBase64Url', () => {
  it('should convert ArrayBuffer to Base64URL format', () => {
    const buffer = new TextEncoder().encode('hello').buffer;
    const result = arrayBufferToBase64Url(buffer);
    expect(typeof result).toEqual('string');
    expect(result).toEqual('aGVsbG8');
  });

  describe('Base64URL format compliance', () => {
    it('should not contain plus (+) characters', () => {
      // Create buffer that would produce + in standard base64
      const buffer = new Uint8Array([251, 239]).buffer;
      const result = arrayBufferToBase64Url(buffer);
      expect(result).not.toContain('+');
    });

    it('should not contain slash (/) characters', () => {
      // Create buffer that would produce / in standard base64
      const buffer = new Uint8Array([255, 255]).buffer;
      const result = arrayBufferToBase64Url(buffer);
      expect(result).not.toContain('/');
    });

    it('should not contain padding (=) characters', () => {
      // "a" would produce "YQ==" in standard base64
      const buffer = new TextEncoder().encode('a').buffer;
      const result = arrayBufferToBase64Url(buffer);
      expect(result).not.toContain('=');
    });
  });

  it('should handle empty buffer', () => {
    const buffer = new ArrayBuffer(0);
    const result = arrayBufferToBase64Url(buffer);
    expect(result).toEqual('');
  });

  it('should produce different outputs for different inputs', () => {
    const buffer1 = new TextEncoder().encode('hello').buffer;
    const buffer2 = new TextEncoder().encode('world').buffer;
    const result1 = arrayBufferToBase64Url(buffer1);
    const result2 = arrayBufferToBase64Url(buffer2);
    expect(result1).not.toEqual(result2);
  });
});

describe('base64UrlToArrayBuffer', () => {
  it('should convert Base64URL string to ArrayBuffer', () => {
    const base64url = 'aGVsbG8'; // "hello" in base64url
    const result = base64UrlToArrayBuffer(base64url);
    expect(result).toBeInstanceOf(ArrayBuffer);
    const decoded = new TextDecoder().decode(result);
    expect(decoded).toEqual('hello');
  });

  it('should handle Base64URL characters (- and _)', () => {
    // Create a known value that would use - and _ in base64url
    const buffer = new Uint8Array([251, 239, 255, 255]).buffer;
    const base64url = arrayBufferToBase64Url(buffer);
    const result = base64UrlToArrayBuffer(base64url);
    const resultArray = new Uint8Array(result);
    expect(resultArray).toEqual(new Uint8Array([251, 239, 255, 255]));
  });

  it('should handle empty string', () => {
    const result = base64UrlToArrayBuffer('');
    expect(result.byteLength).toEqual(0);
  });

  it('should roundtrip with arrayBufferToBase64Url', () => {
    const original = new TextEncoder().encode('Hello, World! こんにちは').buffer;
    const base64url = arrayBufferToBase64Url(original);
    const decoded = base64UrlToArrayBuffer(base64url);
    const originalArray = new Uint8Array(original);
    const decodedArray = new Uint8Array(decoded);
    expect(decodedArray).toEqual(originalArray);
  });

  it('should handle strings without padding', () => {
    // "a" encodes to "YQ" (no padding in base64url)
    const result = base64UrlToArrayBuffer('YQ');
    const decoded = new TextDecoder().decode(result);
    expect(decoded).toEqual('a');
  });
});

// RFC 7515 §2 / Appendix C + RFC 8725 §3.11 (strict parsing): the strict decoder must
// refuse any non-canonical base64url input on security-sensitive JWS decode paths.
describe('base64UrlToArrayBufferStrict', () => {
  it('should decode a canonical base64url string', () => {
    const decoded = new TextDecoder().decode(base64UrlToArrayBufferStrict('aGVsbG8'));
    expect(decoded).toEqual('hello');
  });

  it('should accept the URL-safe alphabet (- and _)', () => {
    const buffer = new Uint8Array([251, 239, 255, 255]).buffer;
    const base64url = arrayBufferToBase64Url(buffer);
    const result = new Uint8Array(base64UrlToArrayBufferStrict(base64url));
    expect(result).toEqual(new Uint8Array([251, 239, 255, 255]));
  });

  it('should reject standard base64 padding character "="', () => {
    expect(() => base64UrlToArrayBufferStrict('aGVsbG8=')).toThrow(
      'Invalid base64url: contains characters outside the base64url alphabet',
    );
  });

  it('should reject standard base64 characters "+" and "/"', () => {
    expect(() => base64UrlToArrayBufferStrict('ab+/')).toThrow(
      'Invalid base64url: contains characters outside the base64url alphabet',
    );
  });

  it('should reject whitespace', () => {
    expect(() => base64UrlToArrayBufferStrict('aGVs bG8')).toThrow(
      'Invalid base64url: contains characters outside the base64url alphabet',
    );
  });

  it('should reject an input whose length mod 4 equals 1', () => {
    // 5 chars -> len % 4 === 1, an impossible base64 remainder.
    expect(() => base64UrlToArrayBufferStrict('aGVsb')).toThrow(
      'Invalid base64url: malformed length',
    );
  });
});

// Helper functions to generate test keys
async function generateRsaKeyPair(hash: 'SHA-256' | 'SHA-384' | 'SHA-512' = 'SHA-256') {
  return crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash },
    true,
    ['sign', 'verify']
  );
}

async function generateEcKeyPair(curve: 'P-256' | 'P-384' | 'P-521' = 'P-256') {
  return crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: curve },
    true,
    ['sign', 'verify']
  );
}

describe('verify', () => {
  describe('RSA Verification', () => {
    it('should verify valid RS256 signature', async () => {
      const keyPair = await generateRsaKeyPair('SHA-256');
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

    it('should verify valid RS384 signature', async () => {
      const keyPair = await generateRsaKeyPair('SHA-384');
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

    it('should verify valid RS512 signature', async () => {
      const keyPair = await generateRsaKeyPair('SHA-512');
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

  });

  describe('ECDSA Verification', () => {
    it('should verify valid ES256 signature', async () => {
      const keyPair = await generateEcKeyPair('P-256');
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

    it('should verify valid ES384 signature', async () => {
      const keyPair = await generateEcKeyPair('P-384');
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

    it('should verify valid ES512 signature', async () => {
      const keyPair = await generateEcKeyPair('P-521');
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });
  });

  describe('Invalid Signature Detection', () => {
    it('should reject tampered data', async () => {
      const keyPair = await generateRsaKeyPair();
      const data = 'original data';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify('tampered data', signature, keyPair.publicKey);
      expect(isValid).toEqual(false);
    });

    it('should reject tampered signature', async () => {
      const keyPair = await generateRsaKeyPair();
      const data = 'test data';
      const signature = await signTestData(data, keyPair.privateKey);
      // Tamper with signature by changing multiple characters in the middle
      // to ensure the actual bytes are modified
      const midpoint = Math.floor(signature.length / 2);
      const tamperedSignature =
        signature.slice(0, midpoint - 2) +
        'XXXX' +
        signature.slice(midpoint + 2);
      const isValid = await verify(data, tamperedSignature, keyPair.publicKey);
      expect(isValid).toEqual(false);
    });

    it('should reject signature from different key', async () => {
      const keyPair1 = await generateRsaKeyPair();
      const keyPair2 = await generateRsaKeyPair();
      const data = 'test data';
      const signature = await signTestData(data, keyPair1.privateKey);
      const isValid = await verify(data, signature, keyPair2.publicKey);
      expect(isValid).toEqual(false);
    });
  });

  describe('Edge Cases', () => {
    it('should verify empty string data', async () => {
      const keyPair = await generateRsaKeyPair();
      const data = '';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

    it('should verify UTF-8 data', async () => {
      const keyPair = await generateRsaKeyPair();
      const data = 'こんにちは世界 🌍';
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });

    it('should verify long data', async () => {
      const keyPair = await generateRsaKeyPair();
      const data = 'a'.repeat(10000);
      const signature = await signTestData(data, keyPair.privateKey);
      const isValid = await verify(data, signature, keyPair.publicKey);
      expect(isValid).toEqual(true);
    });
  });
});

describe('extractAlgorithmParamsFromJwk', () => {
  describe('RSA JWK', () => {
    it('should extract RS256 params from RSA jwk with alg=RS256', async () => {
      const keyPair = await generateRsaKeyPair('SHA-256');
      const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      jwk.alg = 'RS256';
      const params = extractAlgorithmParamsFromJwk(jwk);
      expect(params).toEqual({ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' });
    });

    it('should extract RS384 params from RSA jwk with alg=RS384', async () => {
      const keyPair = await generateRsaKeyPair('SHA-384');
      const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      jwk.alg = 'RS384';
      const params = extractAlgorithmParamsFromJwk(jwk);
      expect(params).toEqual({ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' });
    });

    it('should extract RS512 params from RSA jwk with alg=RS512', async () => {
      const keyPair = await generateRsaKeyPair('SHA-512');
      const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      jwk.alg = 'RS512';
      const params = extractAlgorithmParamsFromJwk(jwk);
      expect(params).toEqual({ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' });
    });
  });

  describe('EC JWK', () => {
    it('should extract ES256 params from EC jwk with crv=P-256', async () => {
      const keyPair = await generateEcKeyPair('P-256');
      const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      const params = extractAlgorithmParamsFromJwk(jwk);
      expect(params).toEqual({ name: 'ECDSA', namedCurve: 'P-256' });
    });

    it('should extract ES384 params from EC jwk with crv=P-384', async () => {
      const keyPair = await generateEcKeyPair('P-384');
      const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      const params = extractAlgorithmParamsFromJwk(jwk);
      expect(params).toEqual({ name: 'ECDSA', namedCurve: 'P-384' });
    });

    it('should extract ES512 params from EC jwk with crv=P-521', async () => {
      const keyPair = await generateEcKeyPair('P-521');
      const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
      const params = extractAlgorithmParamsFromJwk(jwk);
      expect(params).toEqual({ name: 'ECDSA', namedCurve: 'P-521' });
    });
  });

  describe('Validation', () => {
    it('should reject unsupported kty', () => {
      const jwk = { kty: 'oct', k: 'abc' } as JsonWebKey;
      expect(() => extractAlgorithmParamsFromJwk(jwk)).toThrow('Unsupported kty');
    });

    it('should reject RSA jwk with unsupported alg', () => {
      const jwk = { kty: 'RSA', alg: 'PS256', n: 'x', e: 'AQAB' } as JsonWebKey;
      expect(() => extractAlgorithmParamsFromJwk(jwk)).toThrow('Unsupported');
    });

    it('should reject EC jwk with unsupported crv', () => {
      const jwk = { kty: 'EC', crv: 'secp256k1', x: 'x', y: 'y' } as JsonWebKey;
      expect(() => extractAlgorithmParamsFromJwk(jwk)).toThrow('Unsupported');
    });
  });
});

describe('generateRandomString', () => {
  it('should return a Base64URL encoded string', () => {
    const result = generateRandomString(32);
    // Base64URL characters only: [A-Za-z0-9_-]
    expect(result).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('should return a 43-character string for 32 bytes (256 bits)', () => {
    const result = generateRandomString(32);
    expect(result).toHaveLength(43);
  });

  it('should return a 22-character string for 16 bytes (128 bits)', () => {
    const result = generateRandomString(16);
    expect(result).toHaveLength(22);
  });

  it('should generate unique values on each call', () => {
    const values = new Set<string>();
    for (let i = 0; i < 100; i++) {
      values.add(generateRandomString(32));
    }
    expect(values.size).toBe(100);
  });
});

describe('rsaModulusBitLength', () => {
  // RFC 7518 §6.3.1.1: the JWK `n` parameter is the base64url-encoded modulus.
  // NIST SP 800-131A Rev.2 requires RSA signing keys to be >= 2048 bits.
  async function exportRsaPublicJwk(modulusLength: number) {
    const pair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    return crypto.subtle.exportKey('jwk', pair.publicKey);
  }

  it('should return 2048 for a 2048-bit RSA modulus', async () => {
    const jwk = await exportRsaPublicJwk(2048);
    expect(rsaModulusBitLength(jwk.n!)).toBe(2048);
  });

  it('should return 1024 for a 1024-bit RSA modulus', async () => {
    const jwk = await exportRsaPublicJwk(1024);
    expect(rsaModulusBitLength(jwk.n!)).toBe(1024);
  });

  it('should ignore a leading zero padding byte in the modulus', async () => {
    // ASN.1/DER integers prepend a 0x00 byte when the high bit is set; the bit
    // length must be measured after stripping that padding.
    const jwk = await exportRsaPublicJwk(2048);
    const raw = new Uint8Array(base64UrlToArrayBuffer(jwk.n!));
    const padded = new Uint8Array(raw.length + 1);
    padded.set(raw, 1); // padded[0] stays 0x00
    const paddedN = arrayBufferToBase64Url(padded.buffer);
    expect(rsaModulusBitLength(paddedN)).toBe(2048);
  });

  it('should ignore multiple leading zero padding bytes in the modulus', async () => {
    const jwk = await exportRsaPublicJwk(2048);
    const raw = new Uint8Array(base64UrlToArrayBuffer(jwk.n!));
    const padded = new Uint8Array(raw.length + 3);
    padded.set(raw, 3); // padded[0..2] stay 0x00
    const paddedN = arrayBufferToBase64Url(padded.buffer);
    expect(rsaModulusBitLength(paddedN)).toBe(2048);
  });

  it('should return 0 for an all-zero modulus', () => {
    const allZero = arrayBufferToBase64Url(new Uint8Array([0, 0, 0]).buffer);
    expect(rsaModulusBitLength(allZero)).toBe(0);
  });
});

describe('resolveJwkSigningAlg', () => {
  // RFC 8725 §3.1: each key is used with exactly one algorithm. A JWK names the
  // one alg it may verify; resolveJwkSigningAlg() derives it from alg, kty and crv.
  describe('RSA JWK', () => {
    // alg is OPTIONAL (RFC 7517 §4.4). An RSA key without it is pinned to RS256,
    // the default of OIDC Core 1.0 and the normalization of DCR validateJwks().
    it('should return RS256 for an RSA key without alg', () => {
      expect(resolveJwkSigningAlg({ kty: 'RSA', n: 'n', e: 'AQAB' })).toBe('RS256');
    });

    it('should return RS384 for an RSA key with alg RS384', () => {
      expect(resolveJwkSigningAlg({ kty: 'RSA', alg: 'RS384', n: 'n', e: 'AQAB' })).toBe('RS384');
    });

    it('should return RS512 for an RSA key with alg RS512', () => {
      expect(resolveJwkSigningAlg({ kty: 'RSA', alg: 'RS512', n: 'n', e: 'AQAB' })).toBe('RS512');
    });

    it('should return undefined for an RSA key whose alg is not RSASSA-PKCS1-v1_5', () => {
      expect(resolveJwkSigningAlg({ kty: 'RSA', alg: 'PS512', n: 'n', e: 'AQAB' })).toBeUndefined();
    });
  });

  // RFC 7518 §3.4: ES256 is P-256, ES384 is P-384 and ES512 is P-521.
  describe('EC JWK', () => {
    it('should return ES256 for a P-256 key', () => {
      expect(resolveJwkSigningAlg({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y' })).toBe('ES256');
    });

    it('should return ES384 for a P-384 key', () => {
      expect(resolveJwkSigningAlg({ kty: 'EC', crv: 'P-384', x: 'x', y: 'y' })).toBe('ES384');
    });

    it('should return ES512 for a P-521 key', () => {
      expect(resolveJwkSigningAlg({ kty: 'EC', crv: 'P-521', x: 'x', y: 'y' })).toBe('ES512');
    });

    it('should return the alg of the curve when the alg agrees with the curve', () => {
      expect(resolveJwkSigningAlg({ kty: 'EC', crv: 'P-384', alg: 'ES384', x: 'x', y: 'y' })).toBe('ES384');
    });

    it('should return undefined when the alg disagrees with the curve', () => {
      expect(resolveJwkSigningAlg({ kty: 'EC', crv: 'P-256', alg: 'ES384', x: 'x', y: 'y' })).toBeUndefined();
    });

    it('should return undefined for an unsupported curve', () => {
      expect(resolveJwkSigningAlg({ kty: 'EC', crv: 'secp256k1', x: 'x', y: 'y' })).toBeUndefined();
    });
  });

  describe('Other keys', () => {
    it('should return undefined for a symmetric key', () => {
      expect(resolveJwkSigningAlg({ kty: 'oct', k: 'secret', alg: 'HS256' })).toBeUndefined();
    });

    it('should return undefined for an OKP key', () => {
      expect(resolveJwkSigningAlg({ kty: 'OKP', crv: 'Ed25519', x: 'x' })).toBeUndefined();
    });

    it('should return undefined for a JWK without kty', () => {
      expect(resolveJwkSigningAlg({ alg: 'RS256', n: 'n', e: 'AQAB' })).toBeUndefined();
    });
  });
});

describe('importJwkForJwsVerification', () => {
  async function rsaPublicJwk(modulusLength = 2048) {
    const pair = await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    );
    return { pair, jwk: await crypto.subtle.exportKey('jwk', pair.publicKey) };
  }

  async function ecPublicJwk(curve: 'P-256' | 'P-384' | 'P-521') {
    const pair = await generateEcKeyPair(curve);
    return { pair, jwk: await crypto.subtle.exportKey('jwk', pair.publicKey) };
  }

  describe('RSA', () => {
    it('should import a 2048-bit RSA key for RS256 that verifies an RS256 signature', async () => {
      const { pair, jwk } = await rsaPublicJwk();
      const signature = await signTestData('signing input', pair.privateKey);

      const key = await importJwkForJwsVerification({ kty: 'RSA', n: jwk.n, e: jwk.e }, 'RS256');

      expect(key.algorithm).toEqual({
        name: 'RSASSA-PKCS1-v1_5',
        hash: { name: 'SHA-256' },
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      });
      expect(key.usages).toEqual(['verify']);
      expect(await verify('signing input', signature, key)).toBe(true);
    });

    // RFC 7518 §3.3: RS384 is RSASSA-PKCS1-v1_5 with SHA-384.
    it('should import an RSA key with alg RS384 to verify with SHA-384', async () => {
      const { jwk } = await rsaPublicJwk();

      const key = await importJwkForJwsVerification({ kty: 'RSA', alg: 'RS384', n: jwk.n, e: jwk.e }, 'RS384');

      expect((key.algorithm as { hash: { name: string } }).hash).toEqual({ name: 'SHA-384' });
    });

    // RFC 8725 §3.1: an RSA key without alg is the RS256 key, so it is not used for RS384.
    it('should reject an RSA key without alg for RS384', async () => {
      const { jwk } = await rsaPublicJwk();

      await expect(importJwkForJwsVerification({ kty: 'RSA', n: jwk.n, e: jwk.e }, 'RS384')).rejects.toThrow(
        'The JWK cannot be used with RS384',
      );
    });

    it('should reject an RSA key whose alg differs from the requested alg', async () => {
      const { jwk } = await rsaPublicJwk();

      await expect(
        importJwkForJwsVerification({ kty: 'RSA', alg: 'RS512', n: jwk.n, e: jwk.e }, 'RS256'),
      ).rejects.toThrow('The JWK cannot be used with RS256');
    });

    // RFC 7518 §3.3: a key of size 2048 bits or larger MUST be used with these algorithms.
    it('should reject an RSA key shorter than 2048 bits', async () => {
      const { jwk } = await rsaPublicJwk(1024);

      await expect(importJwkForJwsVerification({ kty: 'RSA', n: jwk.n, e: jwk.e }, 'RS256')).rejects.toThrow(
        'RSA keys shorter than 2048 bits are not accepted',
      );
    });

    it('should reject an RSA key for an ES alg', async () => {
      const { jwk } = await rsaPublicJwk();

      await expect(importJwkForJwsVerification({ kty: 'RSA', n: jwk.n, e: jwk.e }, 'ES256')).rejects.toThrow(
        'The JWK cannot be used with ES256',
      );
    });
  });

  describe('EC', () => {
    it('should import a P-256 key for ES256 that verifies an ES256 signature', async () => {
      const { pair, jwk } = await ecPublicJwk('P-256');
      const signature = await signTestData('signing input', pair.privateKey);

      const key = await importJwkForJwsVerification({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, 'ES256');

      expect(key.algorithm).toEqual({ name: 'ECDSA', namedCurve: 'P-256' });
      expect(key.usages).toEqual(['verify']);
      expect(await verify('signing input', signature, key)).toBe(true);
    });

    it('should import a P-521 key for ES512', async () => {
      const { jwk } = await ecPublicJwk('P-521');

      const key = await importJwkForJwsVerification({ kty: 'EC', crv: 'P-521', x: jwk.x, y: jwk.y }, 'ES512');

      expect(key.algorithm).toEqual({ name: 'ECDSA', namedCurve: 'P-521' });
    });

    // RFC 7518 §3.4: ES256 is ECDSA using P-256 only.
    it('should reject a P-384 key for ES256', async () => {
      const { jwk } = await ecPublicJwk('P-384');

      await expect(
        importJwkForJwsVerification({ kty: 'EC', crv: 'P-384', x: jwk.x, y: jwk.y }, 'ES256'),
      ).rejects.toThrow('The JWK cannot be used with ES256');
    });

    it('should reject an EC key for an RS alg', async () => {
      const { jwk } = await ecPublicJwk('P-256');

      await expect(
        importJwkForJwsVerification({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, 'RS256'),
      ).rejects.toThrow('The JWK cannot be used with RS256');
    });
  });

  // RFC 8725 §3.2: only the algorithms core verifies are accepted.
  it('should reject an alg core does not verify', async () => {
    const { jwk } = await rsaPublicJwk();

    await expect(
      importJwkForJwsVerification({ kty: 'RSA', alg: 'PS512', n: jwk.n, e: jwk.e }, 'PS512'),
    ).rejects.toThrow('The JWK cannot be used with PS512');
  });

  // Only the public members are imported, so a private member never makes the
  // key a signing key.
  it('should import only the public members of the JWK', async () => {
    const { jwk } = await rsaPublicJwk();

    const key = await importJwkForJwsVerification(
      { kty: 'RSA', n: jwk.n, e: jwk.e, use: 'sig', key_ops: ['verify'], ext: true },
      'RS256',
    );

    expect(key.type).toBe('public');
    expect(key.extractable).toBe(false);
  });
});

describe('PS256 verification', () => {
  it('should accept only explicit PS256 keys and the SHA-256 salt length', async () => {
    const pair = await crypto.subtle.generateKey({
      name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
    }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const key = await importJwkForJwsVerification(jwk, 'PS256');
    expect(resolveJwkSigningAlg(jwk)).toBe('PS256');
    await expect(importJwkForJwsVerification(jwk, 'RS256')).rejects.toThrow();
    for (const saltLength of [32, 20]) {
      const signature = await crypto.subtle.sign({ name: 'RSA-PSS', saltLength }, pair.privateKey, stringToArrayBuffer('input'));
      expect(await verify('input', arrayBufferToBase64Url(signature), key)).toBe(saltLength === 32);
    }
  });
});
