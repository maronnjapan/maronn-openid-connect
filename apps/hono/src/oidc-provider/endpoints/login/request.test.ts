import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { formPostOriginOf, sessionCookieOf, transactionReferenceOf } from './request.js';

describe('transactionReferenceOf', () => {
  it('should return the Cookie header and the transaction_id of the URL as they were sent', () => {
    const request = requestTo('/login?transaction_id=txn-1', { headers: { Cookie: 'theme=dark; __Host-oidc_txn=txn-1' } });

    expect(transactionReferenceOf(request)).toEqual({ cookie: 'theme=dark; __Host-oidc_txn=txn-1', urlTransactionIds: ['txn-1'] });
  });

  // The step decides what a repeated or empty transaction_id means; the mapper keeps every value.
  it('should return every transaction_id of the URL in order, empty ones included', () => {
    const request = requestTo('/login?transaction_id=txn-1&transaction_id=&transaction_id=txn-2');

    expect(transactionReferenceOf(request).urlTransactionIds).toEqual(['txn-1', '', 'txn-2']);
  });

  it('should return a null cookie and no transaction ID for a request with neither', () => {
    expect(transactionReferenceOf(requestTo('/login'))).toEqual({ cookie: null, urlTransactionIds: [] });
  });
});

describe('formPostOriginOf', () => {
  it('should return the Origin and Sec-Fetch-Site headers as they were sent', () => {
    const request = formPost('/login', {}, { Origin: 'https://op.example.com', 'Sec-Fetch-Site': 'same-origin' });

    expect(formPostOriginOf(request)).toEqual({ origin: 'https://op.example.com', secFetchSite: 'same-origin' });
  });

  it('should return null for a header the request does not have', () => {
    expect(formPostOriginOf(formPost('/login', {}))).toEqual({ origin: null, secFetchSite: null });
  });
});

describe('sessionCookieOf', () => {
  it('should return the Cookie header as it was sent', () => {
    const request = requestTo('/login', { headers: { Cookie: 'session_id=sid-1' } });

    expect(sessionCookieOf(request)).toEqual({ cookie: 'session_id=sid-1' });
  });

  it('should return null when the request has no Cookie header', () => {
    expect(sessionCookieOf(requestTo('/login'))).toEqual({ cookie: null });
  });
});

describe('the mappers of the login endpoint', () => {
  // page.tsx reads the form with the body parser of its router: the mappers only read the headers and the URL.
  it('should leave the body unread', () => {
    const request = formPost('/login?transaction_id=txn-1', { username: 'alice' }, { Cookie: '__Host-oidc_txn=txn-1' });

    transactionReferenceOf(request);
    formPostOriginOf(request);
    sessionCookieOf(request);

    expect(request.bodyUsed).toBe(false);
  });
});
