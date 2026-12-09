import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { googleLoginCallbackOf } from './request.js';

describe('googleLoginCallbackOf', () => {
  it('should return the Cookie header and the fields of the form', async () => {
    const request = formPost(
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
    const request = requestTo('/login/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'credential=first&credential=second',
    });

    expect((await googleLoginCallbackOf(request)).params).toEqual({ credential: 'second' });
  });

  it('should leave a file field out', async () => {
    const form = new FormData();
    form.set('credential', 'id-token');
    form.set('upload', new Blob(['data']), 'upload.txt');
    const request = requestTo('/login/google', { method: 'POST', body: form });

    expect((await googleLoginCallbackOf(request)).params).toEqual({ credential: 'id-token' });
  });

  it('should return no field and a null cookie when the body cannot be read as a form', async () => {
    const request = requestTo('/login/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"credential":"id-token"}',
    });

    expect(await googleLoginCallbackOf(request)).toEqual({ cookie: null, params: {} });
  });
});
