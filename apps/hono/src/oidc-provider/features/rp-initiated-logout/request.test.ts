import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { endSessionFormRequestOf, endSessionQueryRequestOf, logoutApprovalOf } from './request.js';

describe('endSessionQueryRequestOf', () => {
  it('should return the Cookie header and the parameters of the query', () => {
    const request = requestTo('/logout?id_token_hint=token-1&state=abc', { headers: { Cookie: 'session=1' } });

    expect(endSessionQueryRequestOf(request)).toEqual({
      cookie: 'session=1',
      parameters: [
        { name: 'id_token_hint', value: 'token-1' },
        { name: 'state', value: 'abc' },
      ],
    });
  });

  // The step that parses the request rejects a parameter sent twice, so the mapper keeps every one.
  it('should keep every value of a parameter sent more than once, in the order they were sent', () => {
    const request = requestTo('/logout?state=first&client_id=rp&state=second');

    expect(endSessionQueryRequestOf(request).parameters).toEqual([
      { name: 'state', value: 'first' },
      { name: 'client_id', value: 'rp' },
      { name: 'state', value: 'second' },
    ]);
  });

  it('should return no parameter and a null cookie for a request that carries neither', () => {
    expect(endSessionQueryRequestOf(requestTo('/logout'))).toEqual({ cookie: null, parameters: [] });
  });
});

describe('endSessionFormRequestOf', () => {
  it('should return the Cookie header and the fields of the form', async () => {
    const request = formPost('/logout', { id_token_hint: 'token-1', state: 'abc' }, { Cookie: 'session=1' });

    expect(await endSessionFormRequestOf(request)).toEqual({
      cookie: 'session=1',
      parameters: [
        { name: 'id_token_hint', value: 'token-1' },
        { name: 'state', value: 'abc' },
      ],
    });
  });

  it('should not read the query of the URL', async () => {
    const request = formPost('/logout?state=from-query', { client_id: 'rp' });

    expect((await endSessionFormRequestOf(request)).parameters).toEqual([{ name: 'client_id', value: 'rp' }]);
  });

  it('should keep only the last value of a field sent more than once', async () => {
    const request = requestTo('/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'state=first&state=second',
    });

    expect((await endSessionFormRequestOf(request)).parameters).toEqual([{ name: 'state', value: 'second' }]);
  });

  it('should leave out a field whose last value is a file', async () => {
    const form = new FormData();
    form.set('state', 'abc');
    form.set('upload', new Blob(['data']), 'upload.txt');
    const request = requestTo('/logout', { method: 'POST', body: form });

    expect((await endSessionFormRequestOf(request)).parameters).toEqual([{ name: 'state', value: 'abc' }]);
  });

  it('should return no parameter when the body cannot be read as a form', async () => {
    const request = requestTo('/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"state":"abc"}',
    });

    expect(await endSessionFormRequestOf(request)).toEqual({ cookie: null, parameters: [] });
  });
});

describe('logoutApprovalOf', () => {
  it('should return the Cookie header and the CSRF token of the form', async () => {
    const request = formPost('/logout/approve', { csrf_token: 'csrf-1' }, { Cookie: 'logout=1' });

    expect(await logoutApprovalOf(request)).toEqual({ cookie: 'logout=1', csrfToken: 'csrf-1' });
  });

  it('should return an empty CSRF token when the body cannot be read as a form', async () => {
    const request = requestTo('/logout/approve', { method: 'POST' });

    expect(await logoutApprovalOf(request)).toEqual({ cookie: null, csrfToken: '' });
  });
});
