import { describe, expect, it } from 'vitest';
import { formPost } from '../../../../../test-support/context.js';
import { googleCallbackCookiesOf, sessionCookieOf } from './request.js';

describe('googleCallbackCookiesOf', () => {
  it('should return the Cookie header as it was sent, and leave the body unread', () => {
    const request = formPost(
      '/login/google',
      { credential: 'google-id-token', g_csrf_token: 'csrf-1' },
      { Cookie: 'g_csrf_token=csrf-1; session_id=sid-1' },
    );

    expect(googleCallbackCookiesOf(request)).toEqual({ cookie: 'g_csrf_token=csrf-1; session_id=sid-1' });
    expect(request.bodyUsed).toBe(false);
  });

  it('should return null when the request has no Cookie header', () => {
    expect(googleCallbackCookiesOf(formPost('/login/google', {}))).toEqual({ cookie: null });
  });
});

describe('sessionCookieOf', () => {
  it('should return the Cookie header as it was sent, and leave the body unread', () => {
    const request = formPost('/login/google', { credential: 'google-id-token' }, { Cookie: 'session_id=sid-1; g_csrf_token=csrf-1' });

    expect(sessionCookieOf(request)).toEqual({ cookie: 'session_id=sid-1; g_csrf_token=csrf-1' });
    expect(request.bodyUsed).toBe(false);
  });

  it('should return null when the request has no Cookie header', () => {
    expect(sessionCookieOf(formPost('/login/google', {}))).toEqual({ cookie: null });
  });
});
