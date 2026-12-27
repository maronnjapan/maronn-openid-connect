import { describe, expect, it, vi } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { createProviderEdge } from '../../app.js';
import type { ProviderRequest } from '../../http.js';
import { loginRequestOf, loginSubmissionOf } from './request.js';

const FORM = 'application/x-www-form-urlencoded';

const edge = createProviderEdge({});

/** A POST to /login with the body as it is written, of the given media type. */
function rawPost(body: string, contentType: string = FORM): ProviderRequest {
  return providerRequestTo('/login?transaction_id=txn-1', { method: 'POST', headers: { 'Content-Type': contentType }, body });
}

describe('loginRequestOf', () => {
  it('should return the Cookie header value and the transaction_id of the query', () => {
    const request = providerRequestTo('/login?transaction_id=txn-1', {
      headers: { Cookie: 'theme=dark; __Host-oidc_txn=txn-1' },
    });

    expect(loginRequestOf(request, edge)).toEqual({
      cookie: 'theme=dark; __Host-oidc_txn=txn-1',
      urlTransactionIds: ['txn-1'],
      request: { cookie: 'theme=dark; __Host-oidc_txn=txn-1' },
    });
  });

  it('should return null for the Cookie header the request does not carry', () => {
    expect(loginRequestOf(providerRequestTo('/login?transaction_id=txn-1'), edge)).toEqual({
      cookie: null,
      urlTransactionIds: ['txn-1'],
      request: { cookie: null },
    });
  });

  it('should return what customSessionRequestInputOf read from the request with the Cookie header value', () => {
    const readUserAgent = vi.fn((request: ProviderRequest) => ({ userAgent: request.headers['user-agent'] }));
    const request = providerRequestTo('/login?transaction_id=txn-1', {
      headers: { Cookie: '__Host-oidc_txn=txn-1', 'User-Agent': 'Example/1.0' },
    });

    expect(loginRequestOf(request, createProviderEdge({ customSessionRequestInputOf: readUserAgent })).request).toEqual({
      cookie: '__Host-oidc_txn=txn-1',
      userAgent: 'Example/1.0',
    });
  });

  describe('transaction_id of the query', () => {
    it('should return no value for a URL without transaction_id', () => {
      expect(loginRequestOf(providerRequestTo('/login?other=1'), edge).urlTransactionIds).toEqual([]);
    });

    // The mapper does not check the values: loadTransaction() refuses a repeated transaction_id.
    it('should return every value of a repeated transaction_id, in the order of the URL', () => {
      const request = providerRequestTo('/login?transaction_id=txn-1&other=1&transaction_id=txn-2');

      expect(loginRequestOf(request, edge).urlTransactionIds).toEqual(['txn-1', 'txn-2']);
    });

    it('should return an empty transaction_id as an empty string, not as a missing one', () => {
      expect(loginRequestOf(providerRequestTo('/login?transaction_id='), edge).urlTransactionIds).toEqual(['']);
    });
  });
});

describe('loginSubmissionOf', () => {
  it('should return the header values, the transaction_id of the query and the fields of the form', async () => {
    const request = providerFormPost(
      '/login?transaction_id=txn-1',
      { transaction_id: 'txn-1', csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' },
      { Cookie: '__Host-oidc_txn=txn-1', Origin: 'https://op.example.com', 'Sec-Fetch-Site': 'same-origin' },
    );

    expect(await loginSubmissionOf(request, edge)).toEqual({
      cookie: '__Host-oidc_txn=txn-1',
      urlTransactionIds: ['txn-1'],
      origin: 'https://op.example.com',
      secFetchSite: 'same-origin',
      request: { cookie: '__Host-oidc_txn=txn-1' },
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      loginMethod: '',
      form: { transaction_id: 'txn-1', csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' },
    });
  });

  it('should return the login method the form names and every field of the form', async () => {
    const request = providerFormPost('/login?transaction_id=txn-1', {
      transaction_id: 'txn-1',
      csrf_token: 'csrf-1',
      login_method: 'totp',
      code: '123456',
    });

    expect(await loginSubmissionOf(request, edge)).toMatchObject({
      loginMethod: 'totp',
      form: { transaction_id: 'txn-1', csrf_token: 'csrf-1', login_method: 'totp', code: '123456' },
    });
  });

  it('should return null for each header the request does not carry', async () => {
    const request = providerFormPost('/login', { username: 'alice' });

    expect(await loginSubmissionOf(request, edge)).toMatchObject({ cookie: null, origin: null, secFetchSite: null });
  });

  // The mapper does not check the values: the steps compare them with the transaction and the issuer.
  it('should return the values as they were sent, without checking or trimming them', async () => {
    const request = providerFormPost(
      '/login?transaction_id=txn-1&transaction_id=txn-2',
      { transaction_id: 'another-flow', csrf_token: ' csrf-1 ', username: ' Alice ', password: ' pass word ' },
      { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' },
    );

    expect(await loginSubmissionOf(request, edge)).toEqual({
      cookie: null,
      urlTransactionIds: ['txn-1', 'txn-2'],
      origin: 'null',
      secFetchSite: 'cross-site',
      request: { cookie: null },
      transactionId: 'another-flow',
      csrfToken: ' csrf-1 ',
      loginMethod: '',
      form: { transaction_id: 'another-flow', csrf_token: ' csrf-1 ', username: ' Alice ', password: ' pass word ' },
    });
  });

  describe('Fields of the form', () => {
    it('should return the last value of a field the form repeats', async () => {
      const request = rawPost(
        'transaction_id=txn-1&transaction_id=txn-2&csrf_token=a&csrf_token=b' +
          '&username=alice&username=bob&password=first&password=second',
      );

      expect(await loginSubmissionOf(request, edge)).toMatchObject({
        transactionId: 'txn-2',
        csrfToken: 'b',
        form: { username: 'bob', password: 'second' },
      });
    });

    it('should return an empty string for a value the form did not send, and leave its field out', async () => {
      const request = providerFormPost('/login', { username: 'alice' });

      const { transactionId, csrfToken, loginMethod, form } = await loginSubmissionOf(request, edge);

      expect({ transactionId, csrfToken, loginMethod, form }).toEqual({
        transactionId: '',
        csrfToken: '',
        loginMethod: '',
        form: { username: 'alice' },
      });
    });
  });

  describe('Body', () => {
    it('should return empty fields, and still the header values, for a body that is not a form', async () => {
      const request = providerRequestTo('/login?transaction_id=txn-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: '__Host-oidc_txn=txn-1', Origin: 'https://op.example.com' },
        body: '{"transaction_id":"txn-1","csrf_token":"csrf-1","username":"alice","password":"correct-password"}',
      });

      expect(await loginSubmissionOf(request, edge)).toEqual({
        cookie: '__Host-oidc_txn=txn-1',
        urlTransactionIds: ['txn-1'],
        origin: 'https://op.example.com',
        secFetchSite: null,
        request: { cookie: '__Host-oidc_txn=txn-1' },
        transactionId: '',
        csrfToken: '',
        loginMethod: '',
        form: {},
      });
    });

    it('should return empty fields for a request without a body', async () => {
      const request = providerRequestTo('/login', { method: 'POST' });

      const { transactionId, csrfToken, loginMethod, form } = await loginSubmissionOf(request, edge);

      expect({ transactionId, csrfToken, loginMethod, form }).toEqual({
        transactionId: '',
        csrfToken: '',
        loginMethod: '',
        form: {},
      });
    });

    it('should return empty fields when the body cannot be read', async () => {
      const request = providerFormPost('/login', { csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' });
      // A body that was already consumed cannot be read a second time.
      await request.readBody();

      const { transactionId, csrfToken, loginMethod, form } = await loginSubmissionOf(request, edge);

      expect({ transactionId, csrfToken, loginMethod, form }).toEqual({
        transactionId: '',
        csrfToken: '',
        loginMethod: '',
        form: {},
      });
    });

    it('should read the body once for all the fields', async () => {
      const request = providerFormPost('/login', { csrf_token: 'csrf-1', username: 'alice', password: 'correct-password' });
      const readBody = vi.spyOn(request, 'readBody');

      const submission = await loginSubmissionOf(request, edge);

      expect(readBody).toHaveBeenCalledTimes(1);
      expect(submission).toMatchObject({ csrfToken: 'csrf-1', form: { username: 'alice', password: 'correct-password' } });
    });
  });
});
