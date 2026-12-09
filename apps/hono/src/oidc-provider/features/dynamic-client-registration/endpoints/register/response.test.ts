import { describe, expect, it } from 'vitest';
import { RegistrationEndpointError, registrationResponseOf } from './response.js';

describe('RegistrationEndpointError', () => {
  it('should take its message from error_description, else from error, else a fixed text', () => {
    const messages = [
      new RegistrationEndpointError({ status: 400, body: { error: 'invalid_client_metadata', error_description: 'bad' } }),
      new RegistrationEndpointError({ status: 429, body: { error: 'too_many_registrations' } }),
      new RegistrationEndpointError({ status: 401, body: null }),
    ].map((error) => error.message);

    expect(messages).toEqual(['bad', 'too_many_registrations', 'client registration endpoint error']);
  });
});

describe('registrationResponseOf', () => {
  it('should describe a JSON body with its status, the no-store pair and the extra headers', () => {
    const response = registrationResponseOf({
      status: 400,
      body: { error: 'invalid_redirect_uri' },
      headers: { 'X-Example': 'yes' },
    });

    expect(response).toEqual({
      status: 400,
      body: { error: 'invalid_redirect_uri' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'X-Example': 'yes' },
    });
  });

  // A description without `body` and `text` is a response without a body (sendResponse() of handler.ts).
  it('should describe no body when the body is null', () => {
    const response = registrationResponseOf({ status: 401, body: null });

    expect(response).toStrictEqual({ status: 401, headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } });
  });
});
