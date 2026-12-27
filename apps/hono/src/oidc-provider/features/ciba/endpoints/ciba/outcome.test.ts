import { CibaVerificationError } from '../../errors.js';
import { describe, expect, it } from 'vitest';
import { pendingCibaRecord } from '../../../../../test-support/browser-flows.js';
import { cibaApprovalLoginOf, cibaScreenLoginOf, verificationFailure } from './outcome.js';

describe('verificationFailure', () => {
  it('should turn a CibaVerificationError into an error outcome with its status', () => {
    expect(verificationFailure(new CibaVerificationError('The sign-in request could not be verified', 403))).toEqual({
      kind: 'error',
      error: 'The sign-in request could not be verified',
      statusCode: 403,
    });
  });

  it('should rethrow any other error', () => {
    const error = new Error('store is down');

    expect(() => verificationFailure(error)).toThrow(error);
  });
});

describe('cibaScreenLoginOf', () => {
  // Who the requests are for, and so which client asks, is known only after the login.
  it('should ask the login for the provider itself, without a scope', () => {
    expect(cibaScreenLoginOf('https://op.example.com')).toEqual({
      clientId: 'https://op.example.com',
      scope: [],
      returnTo: '/ciba',
    });
  });
});

describe('cibaApprovalLoginOf', () => {
  // CIBA Core 1.0 §7.1: acr_values is what the client asked for in the backchannel authentication request.
  it('should ask the login for the client, the scopes and the acr_values of the request', () => {
    expect(cibaApprovalLoginOf(pendingCibaRecord({ acrValues: 'urn:example:mfa' }))).toEqual({
      clientId: 'ciba-client',
      scope: ['openid', 'profile'],
      acrValues: 'urn:example:mfa',
      returnTo: '/ciba',
    });
  });
});
