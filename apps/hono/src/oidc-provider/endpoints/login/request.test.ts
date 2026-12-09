import { describe, expect, it, vi } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { loginRequestOf, loginSubmissionOf } from './request.js';

const FORM = 'application/x-www-form-urlencoded';

/** A POST to /login with the body as it is written, of the given media type. */
function rawPost(body: string, contentType: string = FORM): Request {
  return requestTo('/login?transaction_id=txn-1', { method: 'POST', headers: { 'Content-Type': contentType }, body });
}

describe('loginRequestOf', () => {
  it('should return the Cookie header value and the transaction_id of the query', () => {
    const request = requestTo('/login?transaction_id=txn-1', {
      headers: { Cookie: 'theme=dark; __Host-oidc_txn=txn-1' },
    });

    expect(loginRequestOf(request)).toEqual({
      cookie: 'theme=dark; __Host-oidc_txn=txn-1',
      urlTransactionIds: ['txn-1'],
    });
  });

  it('should return null for the Cookie header the request does not carry', () => {
    expect(loginRequestOf(requestTo('/login?transaction_id=txn-1'))).toEqual({
      cookie: null,
      urlTransactionIds: ['txn-1'],
    });
  });

  describe('transaction_id of the query', () => {
    it('should return no value for a URL without transaction_id', () => {
      expect(loginRequestOf(requestTo('/login?other=1')).urlTransactionIds).toEqual([]);
    });

    // The mapper does not check the values: loadTransaction() refuses a repeated transaction_id.
    it('should return every value of a repeated transaction_id, in the order of the URL', () => {
      const request = requestTo('/login?transaction_id=txn-1&other=1&transaction_id=txn-2');

      expect(loginRequestOf(request).urlTransactionIds).toEqual(['txn-1', 'txn-2']);
    });

    it('should return an empty transaction_id as an empty string, not as a missing one', () => {
      expect(loginRequestOf(requestTo('/login?transaction_id=')).urlTransactionIds).toEqual(['']);
    });
  });
});

describe('loginSubmissionOf', () => {
  it('should return the header values, the transaction_id of the query and the fields of the form', async () => {
    const request = formPost(
      '/login?transaction_id=txn-1',
      { transaction_id: 'txn-1', csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' },
      { Cookie: '__Host-oidc_txn=txn-1', Origin: 'https://op.example.com', 'Sec-Fetch-Site': 'same-origin' },
    );

    expect(await loginSubmissionOf(request)).toEqual({
      cookie: '__Host-oidc_txn=txn-1',
      urlTransactionIds: ['txn-1'],
      origin: 'https://op.example.com',
      secFetchSite: 'same-origin',
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      username: 'alice',
      password: 'correct-password',
    });
  });

  it('should return null for each header the request does not carry', async () => {
    const request = formPost('/login', { username: 'alice' });

    expect(await loginSubmissionOf(request)).toMatchObject({ cookie: null, origin: null, secFetchSite: null });
  });

  // The mapper does not check the values: the steps compare them with the transaction and the issuer.
  it('should return the values as they were sent, without checking or trimming them', async () => {
    const request = formPost(
      '/login?transaction_id=txn-1&transaction_id=txn-2',
      { transaction_id: 'another-flow', csrf_token: ' csrf-1 ', username: ' Alice ', password: ' pass word ' },
      { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' },
    );

    expect(await loginSubmissionOf(request)).toEqual({
      cookie: null,
      urlTransactionIds: ['txn-1', 'txn-2'],
      origin: 'null',
      secFetchSite: 'cross-site',
      transactionId: 'another-flow',
      csrfToken: ' csrf-1 ',
      username: ' Alice ',
      password: ' pass word ',
    });
  });

  describe('Fields of the form', () => {
    it('should return the last value of a field the form repeats', async () => {
      const request = rawPost(
        'transaction_id=txn-1&transaction_id=txn-2&csrf_token=a&csrf_token=b' +
          '&username=alice&username=bob&password=first&password=second',
      );

      expect(await loginSubmissionOf(request)).toMatchObject({
        transactionId: 'txn-2',
        csrfToken: 'b',
        username: 'bob',
        password: 'second',
      });
    });

    it('should return an empty string for a field the form did not send', async () => {
      const request = formPost('/login', { username: 'alice' });

      expect(await loginSubmissionOf(request)).toMatchObject({
        transactionId: '',
        csrfToken: '',
        username: 'alice',
        password: '',
      });
    });

    it('should return an empty string for a field that is a file', async () => {
      const form = new FormData();
      form.set('csrf_token', 'csrf-1');
      form.set('username', new File(['alice'], 'username.txt', { type: 'text/plain' }));
      const request = requestTo('/login', { method: 'POST', body: form });

      expect(await loginSubmissionOf(request)).toMatchObject({ csrfToken: 'csrf-1', username: '' });
    });
  });

  describe('Body', () => {
    it('should return empty fields, and still the header values, for a body that is not a form', async () => {
      const request = requestTo('/login?transaction_id=txn-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: '__Host-oidc_txn=txn-1', Origin: 'https://op.example.com' },
        body: '{"transaction_id":"txn-1","csrf_token":"csrf-1","username":"alice","password":"correct-password"}',
      });

      expect(await loginSubmissionOf(request)).toEqual({
        cookie: '__Host-oidc_txn=txn-1',
        urlTransactionIds: ['txn-1'],
        origin: 'https://op.example.com',
        secFetchSite: null,
        transactionId: '',
        csrfToken: '',
        username: '',
        password: '',
      });
    });

    it('should return empty fields for a request without a body', async () => {
      const request = requestTo('/login', { method: 'POST' });

      expect(await loginSubmissionOf(request)).toMatchObject({
        transactionId: '',
        csrfToken: '',
        username: '',
        password: '',
      });
    });

    it('should return empty fields when the body cannot be read', async () => {
      const request = formPost('/login', { csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' });
      // A body that was already consumed cannot be read a second time.
      await request.text();

      expect(await loginSubmissionOf(request)).toMatchObject({
        transactionId: '',
        csrfToken: '',
        username: '',
        password: '',
      });
    });

    it('should read the body once for all the fields', async () => {
      const request = formPost('/login', { csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' });
      const formData = vi.spyOn(request, 'formData');

      const submission = await loginSubmissionOf(request);

      expect(formData).toHaveBeenCalledTimes(1);
      expect(request.bodyUsed).toBe(true);
      expect(submission).toMatchObject({ csrfToken: 'csrf-1', username: 'alice', password: 'correct-password' });
    });
  });
});
