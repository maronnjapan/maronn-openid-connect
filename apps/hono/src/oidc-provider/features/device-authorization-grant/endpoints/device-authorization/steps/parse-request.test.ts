import { describe, expect, it } from 'vitest';
import { DeviceAuthorizationEndpointError } from '../response.js';
import { parseDeviceAuthorizationRequest, type DeviceAuthorizationRequestInput } from './parse-request.js';

/** The values of a form POST to the device authorization endpoint, with the given ones replaced. */
function formRequest(input: Partial<DeviceAuthorizationRequestInput> = {}): DeviceAuthorizationRequestInput {
  return { contentType: 'application/x-www-form-urlencoded', authorization: null, body: '', ...input };
}

/** What the step throws for the input. */
function failureOf(input: DeviceAuthorizationRequestInput): unknown {
  try {
    parseDeviceAuthorizationRequest(input);
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('parseDeviceAuthorizationRequest', () => {
  // RFC 8628 §3.1: the request is an application/x-www-form-urlencoded POST.
  it('should return the form parameters and the Authorization header', () => {
    const input = formRequest({
      authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
      body: new URLSearchParams({ client_id: 'device-client', scope: 'openid profile' }).toString(),
    });

    expect(parseDeviceAuthorizationRequest(input)).toEqual({
      params: { client_id: 'device-client', scope: 'openid profile' },
      authorization: 'Basic ZGV2aWNlLWNsaWVudDpzZWNyZXQ=',
    });
  });

  it('should accept a form media type with a charset parameter and return an empty authorization without the header', () => {
    const input = formRequest({
      contentType: 'Application/X-WWW-Form-Urlencoded; charset=UTF-8',
      authorization: null,
      body: 'client_id=device-client',
    });

    expect(parseDeviceAuthorizationRequest(input)).toEqual({
      params: { client_id: 'device-client' },
      authorization: '',
    });
  });

  // RFC 8628 §3.1: any other body format is a malformed request.
  it('should reject a JSON body with invalid_request', () => {
    const error = failureOf(formRequest({
      contentType: 'application/json',
      body: JSON.stringify({ client_id: 'device-client' }),
    }));

    expect(error).toBeInstanceOf(DeviceAuthorizationEndpointError);
    expect(error).toMatchObject({
      response: {
        status: 400,
        body: {
          error: 'invalid_request',
          error_description: 'Device authorization requests must use application/x-www-form-urlencoded',
        },
      },
    });
  });

  // RFC 8628 §3.1: a request without a Content-Type does not say it is a form either.
  it('should reject a request without a Content-Type with invalid_request', () => {
    const error = failureOf(formRequest({ contentType: null, body: 'client_id=device-client' }));

    expect(error).toBeInstanceOf(DeviceAuthorizationEndpointError);
    expect(error).toMatchObject({ response: { status: 400, body: { error: 'invalid_request' } } });
  });

  // RFC 6749 §3.1: request parameters MUST NOT be included more than once.
  it('should reject a repeated parameter with invalid_request naming the parameter', () => {
    const error = failureOf(formRequest({ body: 'client_id=device-client&scope=openid&scope=email' }));

    expect(error).toMatchObject({
      response: {
        status: 400,
        body: { error: 'invalid_request', error_description: 'Parameter "scope" must not be repeated' },
      },
    });
  });

  // A body the handler could not read is not the client's mistake: a plain Error, which the endpoint answers with 500.
  it('should throw a plain Error when the body could not be read', () => {
    const error = failureOf(formRequest({ body: null }));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(DeviceAuthorizationEndpointError);
    expect((error as Error).message).toBe('The body of the device authorization request could not be read');
  });
});
