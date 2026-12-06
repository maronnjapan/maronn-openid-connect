import { TokenError, TokenErrorCode } from '@maronn-openid-connect/core';
import { BackchannelAuthenticationError } from '@maronn-openid-connect/experimental/ciba';
import { describe, expect, it } from 'vitest';
import { BackchannelAuthenticationEndpointError } from '../response.js';
import { respondBackchannelAuthenticationError } from './respond-error.js';

/** The no-store pair every answer of the endpoint carries. */
const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

describe('respondBackchannelAuthenticationError', () => {
  it('should answer a BackchannelAuthenticationEndpointError with its status, body and headers', () => {
    const error = new BackchannelAuthenticationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad body' },
      headers: { 'X-Reason': 'malformed' },
    });

    expect(respondBackchannelAuthenticationError(error)).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'bad body' },
      headers: { ...NO_STORE, 'X-Reason': 'malformed' },
    });
  });

  // CIBA Core 1.0 §13: what the experimental package rejects is a 400 OAuth error.
  it('should answer a BackchannelAuthenticationError with 400 and its code', () => {
    const response = respondBackchannelAuthenticationError(
      new BackchannelAuthenticationError('unknown_user_id', 'The login_hint could not be matched to a user'),
    );

    expect(response).toEqual({
      status: 400,
      body: { error: 'unknown_user_id', error_description: 'The login_hint could not be matched to a user' },
      headers: NO_STORE,
    });
  });

  // RFC 6749 §5.2: invalid_client answers 401 with the scheme in WWW-Authenticate.
  it('should answer an invalid_client TokenError with 401 and WWW-Authenticate', () => {
    const response = respondBackchannelAuthenticationError(new TokenError(TokenErrorCode.InvalidClient, 'Client authentication failed'));

    expect(response).toEqual({
      status: 401,
      body: { error: 'invalid_client', error_description: 'Client authentication failed' },
      headers: { ...NO_STORE, 'WWW-Authenticate': 'Basic realm="Client Authentication"' },
    });
  });

  it('should answer a TokenError other than invalid_client with 400 and no WWW-Authenticate', () => {
    const response = respondBackchannelAuthenticationError(
      new TokenError(TokenErrorCode.InvalidRequest, 'Multiple client authentication methods provided'),
    );

    expect(response).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Multiple client authentication methods provided' },
      headers: NO_STORE,
    });
  });

  it('should answer any other error with 500 server_error, no-store', () => {
    expect(respondBackchannelAuthenticationError(new Error('store is down'))).toEqual({
      status: 500,
      body: { error: 'server_error' },
      headers: NO_STORE,
    });
  });
});
