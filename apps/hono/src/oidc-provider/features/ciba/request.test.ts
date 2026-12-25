import { describe, expect, it } from 'vitest';
import { providerFormPost, providerRequestTo } from '../../../test-support/context.js';
import { createProviderEdge } from '../../app.js';
import {
  backchannelAuthenticationRequestOf,
  cibaDecisionSubmissionOf,
  cibaDeviceRequestOf,
  cibaLoginSubmissionOf,
} from './request.js';

const edge = createProviderEdge({});

describe('backchannelAuthenticationRequestOf', () => {
  it('should return the Content-Type and Authorization header values and the body as text', async () => {
    const request = providerRequestTo('/backchannel_authentication', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
      },
      body: 'scope=openid&login_hint=alice',
    });

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded;charset=UTF-8',
      authorization: 'Basic Y2liYS1jbGllbnQ6c2VjcmV0',
      body: 'scope=openid&login_hint=alice',
    });
  });

  it('should return null for a header the request does not carry and an empty body for a request without one', async () => {
    const request = providerRequestTo('/backchannel_authentication', { method: 'POST' });

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({ contentType: null, authorization: null, body: '' });
  });

  // The mapper does not check the values: a body of another media type comes back as it was sent.
  it('should return the body unparsed, whatever its media type', async () => {
    const request = providerRequestTo('/backchannel_authentication', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"login_hint":"alice"}',
    });

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({
      contentType: 'application/json',
      authorization: null,
      body: '{"login_hint":"alice"}',
    });
  });

  it('should return a null body when the body cannot be read', async () => {
    const request = providerRequestTo('/backchannel_authentication', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'scope=openid&login_hint=alice',
    });
    // A body that was already consumed cannot be read a second time.
    await request.readBody();

    expect(await backchannelAuthenticationRequestOf(request)).toEqual({
      contentType: 'application/x-www-form-urlencoded',
      authorization: null,
      body: null,
    });
  });
});

describe('cibaDeviceRequestOf', () => {
  it('should return the value of the Cookie header', () => {
    const request = providerRequestTo('/ciba', { headers: { Cookie: 'ciba_session=abc; other=1' } });

    expect(cibaDeviceRequestOf(request, edge)).toEqual({
      cookie: 'ciba_session=abc; other=1',
      request: { cookie: 'ciba_session=abc; other=1' },
    });
  });

  it('should return null for a request without a Cookie header', () => {
    expect(cibaDeviceRequestOf(providerRequestTo('/ciba'), edge)).toEqual({ cookie: null, request: { cookie: null } });
  });
});

describe('cibaLoginSubmissionOf', () => {
  it('should return the Cookie header and the fields of the login form', async () => {
    const request = providerFormPost(
      '/ciba/login',
      { login_transaction_id: 'login-1', csrf_token: 'csrf-1', username: 'alice', password: 'secret' },
      { Cookie: 'ciba_session=abc' },
    );

    expect(await cibaLoginSubmissionOf(request, edge)).toEqual({
      cookie: 'ciba_session=abc',
      request: { cookie: 'ciba_session=abc' },
      loginTransactionId: 'login-1',
      csrfToken: 'csrf-1',
      username: 'alice',
      password: 'secret',
    });
  });

  it('should return an empty string for a field the form does not carry', async () => {
    const request = providerFormPost('/ciba/login', { username: 'alice' });

    expect(await cibaLoginSubmissionOf(request, edge)).toEqual({
      cookie: null,
      request: { cookie: null },
      loginTransactionId: '',
      csrfToken: '',
      username: 'alice',
      password: '',
    });
  });

  it('should return the last value of a field sent more than once', async () => {
    const request = providerRequestTo('/ciba/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'username=alice&username=bob',
    });

    expect((await cibaLoginSubmissionOf(request, edge)).username).toBe('bob');
  });

  it('should return empty fields when the body cannot be read as a form', async () => {
    const request = providerRequestTo('/ciba/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: 'ciba_session=abc' },
      body: '{"username":"alice"}',
    });

    expect(await cibaLoginSubmissionOf(request, edge)).toEqual({
      cookie: 'ciba_session=abc',
      request: { cookie: 'ciba_session=abc' },
      loginTransactionId: '',
      csrfToken: '',
      username: '',
      password: '',
    });
  });
});

describe('cibaDecisionSubmissionOf', () => {
  it('should return the Cookie header and the fields of the decision form', async () => {
    const request = providerFormPost(
      '/ciba/approve',
      { auth_req_id: 'req-1', csrf_token: 'csrf-1', decision: 'approve' },
      { Cookie: 'ciba_session=abc' },
    );

    expect(await cibaDecisionSubmissionOf(request, edge)).toEqual({
      cookie: 'ciba_session=abc',
      request: { cookie: 'ciba_session=abc' },
      authReqId: 'req-1',
      csrfToken: 'csrf-1',
      decision: 'approve',
    });
  });

  // The mapper does not check the values: the decide step rejects a decision it does not know.
  it('should return a decision it does not know as it was sent', async () => {
    const request = providerFormPost('/ciba/approve', { auth_req_id: 'req-1', csrf_token: 'csrf-1', decision: 'maybe' });

    expect((await cibaDecisionSubmissionOf(request, edge)).decision).toBe('maybe');
  });

  it('should return empty fields when the body cannot be read as a form', async () => {
    const request = providerRequestTo('/ciba/approve', { method: 'POST' });

    expect(await cibaDecisionSubmissionOf(request, edge)).toEqual({
      cookie: null,
      request: { cookie: null },
      authReqId: '',
      csrfToken: '',
      decision: '',
    });
  });
});
