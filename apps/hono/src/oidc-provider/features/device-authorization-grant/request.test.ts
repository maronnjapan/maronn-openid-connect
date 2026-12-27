import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { createProviderEdge } from '../../app.js';
import {
  deviceApprovalRequestOf,
  deviceAuthorizationRequestOf,
  deviceDecisionSubmissionOf,
  deviceUserCodeSubmissionOf,
} from './request.js';

const edge = createProviderEdge({});

describe('deviceAuthorizationRequestOf', () => {
  it('should return the Content-Type and Authorization header values and the body as text', async () => {
    const request = providerRequestTo('/device_authorization', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
      },
      body: 'client_id=device-client&scope=openid+profile',
    });

    expect(await deviceAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
      authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
      body: 'client_id=device-client&scope=openid+profile',
    });
  });

  it('should return null for a header the request does not carry and an empty body for a request without one', async () => {
    const request = providerRequestTo('/device_authorization', { method: 'POST' });

    expect(await deviceAuthorizationRequestOf(request)).toEqual({ contentType: null, authorization: null, body: '' });
  });

  // The mapper does not check the values: a body of another media type comes back as it was sent.
  it('should return the body unparsed, whatever its media type', async () => {
    const request = providerRequestTo('/device_authorization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"client_id":"device-client"}',
    });

    expect(await deviceAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"client_id":"device-client"}',
    });
  });

  it('should return a null body when the body cannot be read', async () => {
    const request = providerRequestTo('/device_authorization', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'client_id=device-client',
    });
    // A body that was already consumed cannot be read a second time.
    await request.readBody();

    expect(await deviceAuthorizationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: null,
    });
  });
});

describe('deviceUserCodeSubmissionOf', () => {
  it('should return the user code of the form, and the Origin and Sec-Fetch-Site headers', async () => {
    const request = providerFormPost(
      '/device',
      { user_code: 'WDJB-MJHT' },
      { Origin: 'https://op.example.com', 'Sec-Fetch-Site': 'same-origin' },
    );

    expect(await deviceUserCodeSubmissionOf(request)).toEqual({
      origin: 'https://op.example.com',
      secFetchSite: 'same-origin',
      userCode: 'WDJB-MJHT',
    });
  });

  // The mapper does not check the values: the step that looks the code up normalizes and rejects it.
  it('should return the user code as it was typed', async () => {
    const request = providerFormPost('/device', { user_code: ' wdjb mjht ' });

    expect((await deviceUserCodeSubmissionOf(request)).userCode).toBe(' wdjb mjht ');
  });

  it('should return an empty user code and null for the headers when the request carries none of them', async () => {
    const request = providerRequestTo('/device', { method: 'POST' });

    expect(await deviceUserCodeSubmissionOf(request)).toEqual({ origin: null, secFetchSite: null, userCode: '' });
  });
});

describe('deviceApprovalRequestOf', () => {
  it('should return the Cookie header and the user code of the query', () => {
    const request = providerRequestTo('/device/approve?user_code=WDJB-MJHT', { headers: { Cookie: 'device_session=abc' } });

    expect(deviceApprovalRequestOf(request, edge)).toEqual({
      cookie: 'device_session=abc',
      request: { cookie: 'device_session=abc' },
      userCode: 'WDJB-MJHT',
    });
  });

  it('should return an empty user code and a null cookie when the request carries neither', () => {
    expect(deviceApprovalRequestOf(providerRequestTo('/device/approve'), edge)).toEqual({
      cookie: null,
      request: { cookie: null },
      userCode: '',
    });
  });
});

describe('deviceDecisionSubmissionOf', () => {
  it('should return the Cookie header and the fields of the decision form', async () => {
    const request = providerFormPost(
      '/device/approve',
      { user_code: 'WDJB-MJHT', csrf_token: 'csrf-1', decision: 'deny' },
      { Cookie: 'device_session=abc' },
    );

    expect(await deviceDecisionSubmissionOf(request, edge)).toEqual({
      cookie: 'device_session=abc',
      request: { cookie: 'device_session=abc' },
      userCode: 'WDJB-MJHT',
      csrfToken: 'csrf-1',
      decision: 'deny',
    });
  });

  it('should return empty fields when the body cannot be read as a form', async () => {
    const request = providerRequestTo('/device/approve', { method: 'POST' });

    expect(await deviceDecisionSubmissionOf(request, edge)).toEqual({
      cookie: null,
      request: { cookie: null },
      userCode: '',
      csrfToken: '',
      decision: '',
    });
  });
});
