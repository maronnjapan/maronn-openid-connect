import { describe, expect, it } from 'vitest';
import { DeviceAuthorizationEndpointError } from '../response.js';
import { parseDeviceAuthorizationRequest, type DeviceAuthorizationRequestInput } from './parse-request.js';

/** What the mapper reads from a device authorization request sent as a form. */
function formInput(overrides: Partial<DeviceAuthorizationRequestInput> = {}): DeviceAuthorizationRequestInput {
  return { contentType: 'application/x-www-form-urlencoded', authorization: null, body: 'client_id=device-client', ...overrides };
}

describe('parseDeviceAuthorizationRequest', () => {
  // RFC 8628 §3.1: the request is an application/x-www-form-urlencoded POST.
  it('should return the form parameters and the Authorization header', () => {
    const input = formInput({ body: 'client_id=device-client&scope=openid+profile', authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=' });

    expect(parseDeviceAuthorizationRequest(input)).toEqual({
      params: { client_id: 'device-client', scope: 'openid profile' },
      authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
    });
  });

  it('should accept a form media type with a charset parameter and return an empty authorization without the header', () => {
    expect(parseDeviceAuthorizationRequest(formInput({ contentType: 'Application/X-WWW-Form-Urlencoded; charset=UTF-8' }))).toEqual({
      params: { client_id: 'device-client' },
      authorization: '',
    });
  });

  // RFC 8628 §3.1: any other body format is a malformed request.
  it('should reject a JSON body with invalid_request', () => {
    const parse = () =>
      parseDeviceAuthorizationRequest(formInput({ contentType: 'application/json', body: JSON.stringify({ client_id: 'device-client' }) }));

    expect(parse).toThrow(DeviceAuthorizationEndpointError);
    expect(parse).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: {
            error: 'invalid_request',
            error_description: 'Device authorization requests must use application/x-www-form-urlencoded',
          },
        },
      }),
    );
  });

  it('should reject a request without a Content-Type with invalid_request', () => {
    expect(() => parseDeviceAuthorizationRequest(formInput({ contentType: null }))).toThrow(DeviceAuthorizationEndpointError);
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should reject a repeated parameter with invalid_request naming the parameter', () => {
    expect(() => parseDeviceAuthorizationRequest(formInput({ body: 'client_id=device-client&scope=openid&scope=email' }))).toThrow(
      expect.objectContaining({
        response: {
          status: 400,
          body: { error: 'invalid_request', error_description: 'Parameter "scope" must not be repeated' },
        },
      }),
    );
  });

  // A body the OP cannot read is its own failure, answered with 500 server_error by respondDeviceAuthorizationError().
  it('should throw an error that is not a DeviceAuthorizationEndpointError when the body could not be read', () => {
    const parse = () => parseDeviceAuthorizationRequest(formInput({ body: null }));

    expect(parse).toThrow('The body of the device authorization request could not be read');
    expect(parse).not.toThrow(DeviceAuthorizationEndpointError);
  });

  // The Content-Type is checked before the body, as it was before the mapper read the body.
  it('should reject a body that is not a form with invalid_request even when the body could not be read', () => {
    expect(() => parseDeviceAuthorizationRequest(formInput({ contentType: 'application/json', body: null }))).toThrow(
      DeviceAuthorizationEndpointError,
    );
  });
});
