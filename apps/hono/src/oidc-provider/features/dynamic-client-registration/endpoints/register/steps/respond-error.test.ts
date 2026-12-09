import { ClientRegistrationError } from '@maronn-openid-connect/experimental/dynamic-client-registration';
import { describe, expect, it } from 'vitest';
import { RegistrationEndpointError } from '../response.js';
import { respondRegistrationError } from './respond-error.js';

describe('respondRegistrationError', () => {
  it('should send the fixed response of an earlier step as it is', () => {
    const error = new RegistrationEndpointError({ status: 401, body: null, headers: { 'WWW-Authenticate': 'Bearer' } });

    const response = respondRegistrationError(error);

    expect(response.status).toBe(401);
    expect(response.headers).toMatchObject({ 'WWW-Authenticate': 'Bearer' });
    // A null body is a response without a body: neither JSON nor text.
    expect(response).not.toHaveProperty('body');
    expect(response).not.toHaveProperty('text');
  });

  // RFC 7591 §3.2.2: 400 with error and error_description for invalid metadata.
  it('should answer invalid metadata with 400 and the error of the validation', () => {
    const error = new ClientRegistrationError('invalid_client_metadata', 'application_type must be web or native');

    const response = respondRegistrationError(error);

    expect(response.status).toBe(400);
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store' });
    expect(response.body).toEqual({
      error: 'invalid_client_metadata',
      error_description: 'application_type must be web or native',
    });
  });

  // RFC 7591 §3.2.2: the software statement codes are 400 too.
  it('should answer a refused software statement with 400 and its code', () => {
    const error = new ClientRegistrationError('unapproved_software_statement', 'fixed description');

    const response = respondRegistrationError(error);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'unapproved_software_statement', error_description: 'fixed description' });
  });

  // The policy functions may come from another copy of the experimental
  // package (another bundle), whose ClientRegistrationError is another class.
  it('should answer a registration error of the same shape from another copy of the package with 400', () => {
    const error = Object.assign(new Error('fixed description'), {
      name: 'ClientRegistrationError',
      error: 'invalid_software_statement',
      errorDescription: 'fixed description',
    });

    const response = respondRegistrationError(error);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'invalid_software_statement', error_description: 'fixed description' });
  });

  it('should answer any other failure with 500 server_error and nothing about it', () => {
    const response = respondRegistrationError(new Error('store is down at db.internal:5432'));

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'server_error' });
  });
});
