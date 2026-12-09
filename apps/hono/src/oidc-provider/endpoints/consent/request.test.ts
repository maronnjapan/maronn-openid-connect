import { describe, expect, it, vi } from 'vitest';
import { formPost, requestTo } from '../../../test-support/context.js';
import { consentRequestOf, consentSubmissionOf } from './request.js';

const FORM = 'application/x-www-form-urlencoded';

/** A POST to /consent with the body as it is written, of the given media type. */
function rawPost(body: string, contentType: string = FORM): Request {
  return requestTo('/consent?transaction_id=txn-1', { method: 'POST', headers: { 'Content-Type': contentType }, body });
}

describe('consentRequestOf', () => {
  it('should return the Cookie header value and the transaction_id of the query', () => {
    const request = requestTo('/consent?transaction_id=txn-1', {
      headers: { Cookie: 'session_id=sid-1; __Host-oidc_txn=txn-1' },
    });

    expect(consentRequestOf(request)).toEqual({
      cookie: 'session_id=sid-1; __Host-oidc_txn=txn-1',
      urlTransactionIds: ['txn-1'],
    });
  });

  it('should return null for the Cookie header the request does not carry', () => {
    expect(consentRequestOf(requestTo('/consent?transaction_id=txn-1'))).toEqual({
      cookie: null,
      urlTransactionIds: ['txn-1'],
    });
  });

  describe('transaction_id of the query', () => {
    it('should return no value for a URL without transaction_id', () => {
      expect(consentRequestOf(requestTo('/consent?other=1')).urlTransactionIds).toEqual([]);
    });

    // The mapper does not check the values: loadTransaction() refuses a repeated transaction_id.
    it('should return every value of a repeated transaction_id, in the order of the URL', () => {
      const request = requestTo('/consent?transaction_id=txn-1&other=1&transaction_id=txn-2');

      expect(consentRequestOf(request).urlTransactionIds).toEqual(['txn-1', 'txn-2']);
    });

    it('should return an empty transaction_id as an empty string, not as a missing one', () => {
      expect(consentRequestOf(requestTo('/consent?transaction_id=')).urlTransactionIds).toEqual(['']);
    });
  });
});

describe('consentSubmissionOf', () => {
  it('should return the header values, the transaction_id of the query and the fields of the form', async () => {
    const request = formPost(
      '/consent?transaction_id=txn-1',
      { transaction_id: 'txn-1', csrf_token: 'csrf-1', action: 'approve' },
      { Cookie: '__Host-oidc_txn=txn-1', Origin: 'https://op.example.com', 'Sec-Fetch-Site': 'same-origin' },
    );

    expect(await consentSubmissionOf(request)).toEqual({
      cookie: '__Host-oidc_txn=txn-1',
      urlTransactionIds: ['txn-1'],
      origin: 'https://op.example.com',
      secFetchSite: 'same-origin',
      transactionId: 'txn-1',
      csrfToken: 'csrf-1',
      action: 'approve',
    });
  });

  it('should return null for each header the request does not carry', async () => {
    const request = formPost('/consent', { action: 'approve' });

    expect(await consentSubmissionOf(request)).toMatchObject({ cookie: null, origin: null, secFetchSite: null });
  });

  // The mapper does not check the values: the steps compare them with the transaction and the issuer,
  // and validateConsentDecision() accepts exactly 'approve'.
  it('should return the values as they were sent, without checking or trimming them', async () => {
    const request = formPost(
      '/consent?transaction_id=txn-1&transaction_id=txn-2',
      { transaction_id: 'another-flow', csrf_token: ' csrf-1 ', action: ' Approve ' },
      { Origin: 'null', 'Sec-Fetch-Site': 'cross-site' },
    );

    expect(await consentSubmissionOf(request)).toEqual({
      cookie: null,
      urlTransactionIds: ['txn-1', 'txn-2'],
      origin: 'null',
      secFetchSite: 'cross-site',
      transactionId: 'another-flow',
      csrfToken: ' csrf-1 ',
      action: ' Approve ',
    });
  });

  describe('Fields of the form', () => {
    it('should return the last value of a field the form repeats', async () => {
      const request = rawPost('transaction_id=txn-1&transaction_id=txn-2&csrf_token=a&csrf_token=b&action=deny&action=approve');

      expect(await consentSubmissionOf(request)).toMatchObject({
        transactionId: 'txn-2',
        csrfToken: 'b',
        action: 'approve',
      });
    });

    it('should return an empty string for a field the form did not send', async () => {
      const request = formPost('/consent', { csrf_token: 'csrf-1' });

      expect(await consentSubmissionOf(request)).toMatchObject({ transactionId: '', csrfToken: 'csrf-1', action: '' });
    });

    it('should return an empty string for a field that is a file', async () => {
      const form = new FormData();
      form.set('csrf_token', 'csrf-1');
      form.set('action', new File(['approve'], 'action.txt', { type: 'text/plain' }));
      const request = requestTo('/consent', { method: 'POST', body: form });

      expect(await consentSubmissionOf(request)).toMatchObject({ csrfToken: 'csrf-1', action: '' });
    });
  });

  describe('Body', () => {
    it('should return empty fields, and still the header values, for a body that is not a form', async () => {
      const request = requestTo('/consent?transaction_id=txn-1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: '__Host-oidc_txn=txn-1', Origin: 'https://op.example.com' },
        body: '{"transaction_id":"txn-1","csrf_token":"csrf-1","action":"approve"}',
      });

      expect(await consentSubmissionOf(request)).toEqual({
        cookie: '__Host-oidc_txn=txn-1',
        urlTransactionIds: ['txn-1'],
        origin: 'https://op.example.com',
        secFetchSite: null,
        transactionId: '',
        csrfToken: '',
        action: '',
      });
    });

    it('should return empty fields for a request without a body', async () => {
      const request = requestTo('/consent', { method: 'POST' });

      expect(await consentSubmissionOf(request)).toMatchObject({ transactionId: '', csrfToken: '', action: '' });
    });

    it('should return empty fields when the body cannot be read', async () => {
      const request = formPost('/consent', { transaction_id: 'txn-1', csrf_token: 'csrf-1', action: 'approve' });
      // A body that was already consumed cannot be read a second time.
      await request.text();

      expect(await consentSubmissionOf(request)).toMatchObject({ transactionId: '', csrfToken: '', action: '' });
    });

    it('should read the body once for all the fields', async () => {
      const request = formPost('/consent', { transaction_id: 'txn-1', csrf_token: 'csrf-1', action: 'approve' });
      const formData = vi.spyOn(request, 'formData');

      const submission = await consentSubmissionOf(request);

      expect(formData).toHaveBeenCalledTimes(1);
      expect(request.bodyUsed).toBe(true);
      expect(submission).toMatchObject({ transactionId: 'txn-1', csrfToken: 'csrf-1', action: 'approve' });
    });
  });
});
