import { describe, expect, it } from 'vitest';
import { buildLogoutRequestBody, isSuccessfulLogoutResponse } from './logout-request.js';

describe('buildLogoutRequestBody', () => {
  // Back-Channel Logout 1.0 §2.5: the POST body is form-encoded and carries the token in logout_token.
  it('should put the token into the logout_token form parameter', () => {
    expect(buildLogoutRequestBody('a.b.c')).toBe('logout_token=a.b.c');
  });
});

describe('isSuccessfulLogoutResponse', () => {
  // §2.8: 200 OK, and 204 No Content from frameworks that substitute it.
  it('should take 200 and 204 as success and anything else as failure', () => {
    expect(isSuccessfulLogoutResponse(200)).toBe(true);
    expect(isSuccessfulLogoutResponse(204)).toBe(true);
    expect(isSuccessfulLogoutResponse(400)).toBe(false);
    expect(isSuccessfulLogoutResponse(302)).toBe(false);
  });
});
