import { describe, expect, it } from 'vitest';
import { respondRevocation } from './respond.js';

describe('respondRevocation', () => {
  // RFC 7009 §2.2: 200 with an empty body, whether the token was revoked or not found.
  it('should answer 200 without a body, with the no-store and no-cache headers', () => {
    expect(respondRevocation()).toEqual({
      status: 200,
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });
});
