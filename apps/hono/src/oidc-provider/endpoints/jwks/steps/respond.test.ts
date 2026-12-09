import { describe, expect, it } from 'vitest';
import { respondJwks } from './respond.js';

const jwks = { keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid: 'rsa-1', n: 'n-value', e: 'AQAB' }] };

describe('respondJwks', () => {
  it('should describe a 200 response with the JWK Set as its JSON body', () => {
    const response = respondJwks(jwks);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(jwks);
    expect(response.text).toBeUndefined();
  });

  it('should mark the JWK Set cacheable for 3600 seconds', () => {
    expect(respondJwks(jwks).headers).toEqual({ 'Cache-Control': 'public, max-age=3600' });
  });
});
