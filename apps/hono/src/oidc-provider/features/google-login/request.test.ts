import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { createProviderEdge } from '../../app.js';
import { googleLoginCallbackOf } from './request.js';

const edge = createProviderEdge({});

describe('googleLoginCallbackOf', () => {
  it('should return the Cookie header and the fields of the form', async () => {
    const request = providerFormPost(
      '/login/google',
      { credential: 'id-token', g_csrf_token: 'csrf-1', state: 'transaction-1' },
      { Cookie: 'g_csrf_token=csrf-1' },
    );

    expect(await googleLoginCallbackOf(request, edge)).toEqual({
      cookie: 'g_csrf_token=csrf-1',
      params: { credential: 'id-token', g_csrf_token: 'csrf-1', state: 'transaction-1' },
      request: { cookie: 'g_csrf_token=csrf-1' },
    });
  });

  it('should keep the last value of a field sent more than once', async () => {
    const request = providerRequestTo('/login/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'credential=first&credential=second',
    });

    expect((await googleLoginCallbackOf(request, edge)).params).toEqual({ credential: 'second' });
  });

  it('should return no field and a null cookie when the body cannot be read as a form', async () => {
    const request = providerRequestTo('/login/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"credential":"id-token"}',
    });

    expect(await googleLoginCallbackOf(request, edge)).toEqual({
      cookie: null,
      params: {},
      request: { cookie: null },
    });
  });
});
