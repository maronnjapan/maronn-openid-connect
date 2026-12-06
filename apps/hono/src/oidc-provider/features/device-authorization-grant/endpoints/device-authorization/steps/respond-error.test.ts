import { TokenError, TokenErrorCode } from '@maronn-openid-connect/core';
import { DeviceAuthorizationError } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { describe, expect, it } from 'vitest';
import { DeviceAuthorizationEndpointError } from '../response.js';
import { respondDeviceAuthorizationError } from './respond-error.js';

/** The no-store pair every answer of the endpoint carries. */
const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

describe('respondDeviceAuthorizationError', () => {
  it('should answer a DeviceAuthorizationEndpointError with its status, body and headers', () => {
    const error = new DeviceAuthorizationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad body' },
      headers: { 'X-Reason': 'malformed' },
    });

    expect(respondDeviceAuthorizationError(error)).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad body' },
      headers: { ...NO_STORE, 'X-Reason': 'malformed' },
    });
  });

  // RFC 6749 §5.2: what the experimental package rejects is a 400 OAuth error.
  it('should answer a DeviceAuthorizationError with 400 and its code', () => {
    const response = respondDeviceAuthorizationError(new DeviceAuthorizationError('invalid_scope', 'The openid scope is required'));

    expect(response).toEqual({
      status: 400,
      body: { error: 'invalid_scope', error_description: 'The openid scope is required' },
      headers: NO_STORE,
    });
  });

  // RFC 6749 §5.2: invalid_client answers 401 with the scheme in WWW-Authenticate.
  it('should answer an invalid_client TokenError with 401 and WWW-Authenticate', () => {
    const response = respondDeviceAuthorizationError(new TokenError(TokenErrorCode.InvalidClient, 'Client authentication failed'));

    expect(response).toEqual({
      status: 401,
      body: { error: 'invalid_client', error_description: 'Client authentication failed' },
      headers: { ...NO_STORE, 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });
  });

  it('should answer a TokenError without a challenge without WWW-Authenticate', () => {
    const response = respondDeviceAuthorizationError(new TokenError(TokenErrorCode.InvalidRequest, 'Client credentials were sent twice'));

    expect(response).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Client credentials were sent twice' },
      headers: NO_STORE,
    });
  });

  it('should answer any other error with 500 server_error, no-store', () => {
    expect(respondDeviceAuthorizationError(new Error('store is down'))).toEqual({
      status: 500,
      body: { error: 'server_error' },
      headers: NO_STORE,
    });
  });
});
