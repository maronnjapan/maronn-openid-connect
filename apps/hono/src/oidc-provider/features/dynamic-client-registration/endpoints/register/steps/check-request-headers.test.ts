import { describe, expect, it } from 'vitest';
import { dynamicClientRegistrationConfig, type DynamicClientRegistrationConfig } from '../../../config.js';
import { RegistrationEndpointError } from '../response.js';
import { checkRegistrationRequestHeaders } from './check-request-headers.js';

const BODY = '{"redirect_uris":["https://rp.example.com/callback"]}';

/** The dependencies of the step: the generated registration settings, with the given ones replaced. */
function registrationDeps(settings: Partial<DynamicClientRegistrationConfig> = {}) {
  return { dynamicClientRegistrationConfig: { ...dynamicClientRegistrationConfig, ...settings } };
}

/** What the step throws for the header values. */
function failureOf(
  deps: ReturnType<typeof registrationDeps>,
  input: { contentType: string | null; contentLength: string | null },
): unknown {
  try {
    checkRegistrationRequestHeaders(deps, input);
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('checkRegistrationRequestHeaders', () => {
  // RFC 7591 §3.1: the body is application/json; parameters such as charset are fine.
  it('should let an application/json request through, whatever its case and parameters', () => {
    const input = { contentType: 'Application/JSON; charset=utf-8', contentLength: null };

    expect(checkRegistrationRequestHeaders(registrationDeps(), input)).toBeUndefined();
  });

  // RFC 7591 §3.1: a text/plain form post must not pass as JSON (no CORS preflight for it).
  it('should reject a body of another media type with invalid_client_metadata', () => {
    const error = failureOf(registrationDeps(), { contentType: 'text/plain', contentLength: null });

    expect(error).toBeInstanceOf(RegistrationEndpointError);
    expect((error as RegistrationEndpointError).response).toEqual({
      status: 400,
      body: { error: 'invalid_client_metadata', error_description: 'registration requests must use application/json' },
    });
  });

  it('should reject a request without a Content-Type with invalid_client_metadata', () => {
    const error = failureOf(registrationDeps(), { contentType: null, contentLength: null });

    expect(error).toBeInstanceOf(RegistrationEndpointError);
    expect((error as RegistrationEndpointError).response).toMatchObject({
      status: 400,
      body: { error: 'invalid_client_metadata' },
    });
  });

  // The declared size is refused before the body is read; the authoritative
  // check stays the UTF-8 byte count on the body itself (parseRegistrationRequest()).
  it('should reject a Content-Length above maxRegistrationBodyBytes before the body is read', () => {
    const deps = registrationDeps({ maxRegistrationBodyBytes: 16 });

    const error = failureOf(deps, { contentType: 'application/json', contentLength: '17' });

    expect(error).toBeInstanceOf(RegistrationEndpointError);
    expect((error as RegistrationEndpointError).response).toEqual({
      status: 400,
      body: { error: 'invalid_client_metadata', error_description: 'request body must not exceed the configured maximum size' },
    });
  });

  it('should let the request through when the Content-Length equals maxRegistrationBodyBytes', () => {
    const deps = registrationDeps({ maxRegistrationBodyBytes: BODY.length });
    const input = { contentType: 'application/json', contentLength: String(BODY.length) };

    expect(checkRegistrationRequestHeaders(deps, input)).toBeUndefined();
  });

  // A request may come without a Content-Length (chunked transfer); the byte count of the body decides then.
  it('should let a request without a Content-Length through', () => {
    const deps = registrationDeps({ maxRegistrationBodyBytes: 16 });

    expect(checkRegistrationRequestHeaders(deps, { contentType: 'application/json', contentLength: null })).toBeUndefined();
  });
});
