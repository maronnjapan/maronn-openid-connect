import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { googleLoginCallbackOf } from './request.js';

describe('googleLoginCallbackOf', () => {
  it('should return the Cookie header and the fields of the form', async () => {
    const request = providerFormPost(
      '/login/google',
      { credential: 'id-token', g_csrf_token: 'csrf-1', state: 'transaction-1' },
      { Cookie: 'g_csrf_token=csrf-1' },
    );

    expect(await googleLoginCallbackOf(request)).toEqual({
      cookie: 'g_csrf_token=csrf-1',
      params: { credential: 'id-token', g_csrf_token: 'csrf-1', state: 'transaction-1' },
    });
  });

  it('should keep the last value of a field sent more than once', async () => {
    const request = providerRequestTo('/login/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'credential=first&credential=second',
    });

    expect((await googleLoginCallbackOf(request)).params).toEqual({ credential: 'second' });
  });

  it('should return no field and a null cookie when the body cannot be read as a form', async () => {
    const request = providerRequestTo('/login/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"credential":"id-token"}',
    });

    expect(await googleLoginCallbackOf(request)).toEqual({ cookie: null, params: {} });
  });
});
