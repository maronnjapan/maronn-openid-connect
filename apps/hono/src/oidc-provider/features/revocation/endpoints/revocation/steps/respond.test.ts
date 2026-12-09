import { describe, expect, it } from 'vitest';
import { respondRevocation } from './respond.js';

describe('respondRevocation', () => {
  // RFC 7009 §2.2: 200 with an empty body, whether the token was revoked or not found.
  it('should answer 200 with an empty body and no-store headers', () => {
    const response = respondRevocation();

    expect(response.status).toBe(200);
    expect(response.headers).toEqual({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    expect(response.body).toBeUndefined();
    expect(response.text).toBeUndefined();
  });
});
