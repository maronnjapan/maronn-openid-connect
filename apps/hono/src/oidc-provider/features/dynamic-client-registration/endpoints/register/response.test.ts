import { describe, expect, it } from 'vitest';
import { noStore, RegistrationEndpointError } from './response.js';

describe('RegistrationEndpointError', () => {
  it('should take its message from error_description, else from error, else a fixed text', () => {
    const messages = [
      new RegistrationEndpointError({ status: 400, body: { error: 'invalid_client_metadata', error_description: 'bad' } }),
      new RegistrationEndpointError({ status: 429, body: { error: 'too_many_registrations' } }),
      new RegistrationEndpointError({ status: 401 }),
    ].map((error) => error.message);

    expect(messages).toEqual(['bad', 'too_many_registrations', 'client registration endpoint error']);
  });
});

describe('noStore', () => {
  // RFC 7591 §3.2: the answers of the registration endpoint carry the issued credentials, so none is cached.
  it('should add the no-store and no-cache headers and keep the status, the body and the extra headers', () => {
    expect(noStore({ status: 400, body: { error: 'invalid_redirect_uri' }, headers: { 'X-Example': 'yes' } })).toEqual({
      status: 400,
      body: { error: 'invalid_redirect_uri' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'X-Example': 'yes' },
    });
  });

  it('should keep an answer without a body without one', () => {
    expect(noStore({ status: 401, headers: { 'WWW-Authenticate': 'Bearer' } })).toEqual({
      status: 401,
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'WWW-Authenticate': 'Bearer' },
    });
  });

  it('should keep a header of the response over the header of the same name it adds', () => {
    const response = noStore({ status: 201, body: {}, headers: { 'Cache-Control': 'private' } });

    expect(response.headers).toEqual({ 'Cache-Control': 'private', Pragma: 'no-cache' });
  });
});
