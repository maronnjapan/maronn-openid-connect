import { describe, expect, it } from 'vitest';
import {
  dynamicClientRegistrationConfig,
  extendDynamicClientRegistrationConfig,
  type DynamicClientRegistrationConfig,
} from '../../../config.js';
import { RegistrationEndpointError } from '../response.js';
import { checkRegistrationRequestHeaders } from './check-request-headers.js';

/** The dependencies the step reads: the registration settings, with the given changes. */
function registrationDependencies(settings: Partial<DynamicClientRegistrationConfig> = {}) {
  return { dynamicClientRegistrationConfig: extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, settings) };
}

/** The RegistrationEndpointError the step fails with, or undefined when it lets the request through. */
function failureOf(check: () => void): RegistrationEndpointError | undefined {
  try {
    check();
    return undefined;
  } catch (error) {
    return error as RegistrationEndpointError;
  }
}

const NOT_JSON = {
  status: 400,
  body: { error: 'invalid_client_metadata', error_description: 'registration requests must use application/json' },
};
const TOO_LARGE = {
  status: 400,
  body: { error: 'invalid_client_metadata', error_description: 'request body must not exceed the configured maximum size' },
};

describe('checkRegistrationRequestHeaders', () => {
  // RFC 7591 §3.1: the body is application/json; parameters such as charset are fine.
  it('should let an application/json request through, whatever the case and the parameters', () => {
    const deps = registrationDependencies();

    expect(failureOf(() => checkRegistrationRequestHeaders(deps, { contentType: 'application/json', contentLength: null }))).toBeUndefined();
    expect(
      failureOf(() => checkRegistrationRequestHeaders(deps, { contentType: 'Application/JSON; charset=utf-8', contentLength: '52' })),
    ).toBeUndefined();
  });

  // RFC 7591 §3.1: a text/plain form post must not pass as JSON (no CORS preflight for it).
  it('should reject a body of another media type with invalid_client_metadata', () => {
    const error = failureOf(() =>
      checkRegistrationRequestHeaders(registrationDependencies(), { contentType: 'text/plain', contentLength: '52' }),
    );

    expect(error).toBeInstanceOf(RegistrationEndpointError);
    expect(error?.response).toEqual(NOT_JSON);
  });

  it('should reject a request without a Content-Type with invalid_client_metadata', () => {
    const error = failureOf(() => checkRegistrationRequestHeaders(registrationDependencies(), { contentType: null, contentLength: null }));

    expect(error?.response).toEqual(NOT_JSON);
  });

  // The declared size is refused before the body is read; the authoritative
  // check stays the UTF-8 byte count on the body itself.
  it('should reject a Content-Length above maxRegistrationBodyBytes', () => {
    const error = failureOf(() =>
      checkRegistrationRequestHeaders(registrationDependencies({ maxRegistrationBodyBytes: 16 }), {
        contentType: 'application/json',
        contentLength: '17',
      }),
    );

    expect(error).toBeInstanceOf(RegistrationEndpointError);
    expect(error?.response).toEqual(TOO_LARGE);
  });

  it('should let a Content-Length equal to maxRegistrationBodyBytes through', () => {
    const error = failureOf(() =>
      checkRegistrationRequestHeaders(registrationDependencies({ maxRegistrationBodyBytes: 16 }), {
        contentType: 'application/json',
        contentLength: '16',
      }),
    );

    expect(error).toBeUndefined();
  });

  // A Content-Length that is not a number declares nothing: the check on the body decides.
  it('should leave a Content-Length that is not a number to the check on the body', () => {
    const error = failureOf(() =>
      checkRegistrationRequestHeaders(registrationDependencies({ maxRegistrationBodyBytes: 16 }), {
        contentType: 'application/json',
        contentLength: 'lots',
      }),
    );

    expect(error).toBeUndefined();
  });
});
