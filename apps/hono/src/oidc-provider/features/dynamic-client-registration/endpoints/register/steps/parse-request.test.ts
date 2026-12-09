import { describe, expect, it } from 'vitest';
import { dynamicClientRegistrationConfig, type DynamicClientRegistrationConfig } from '../../../config.js';
import { parseRegistrationRequest } from './parse-request.js';

const BODY = '{"redirect_uris":["https://rp.example.com/callback"]}';

/** The dependencies of the step: the generated registration settings, with the given ones replaced. */
function registrationDeps(settings: Partial<DynamicClientRegistrationConfig> = {}) {
  return { dynamicClientRegistrationConfig: { ...dynamicClientRegistrationConfig, ...settings } };
}

/** What the step throws for the body. */
function failureOf(deps: ReturnType<typeof registrationDeps>, body: string | null): unknown {
  try {
    parseRegistrationRequest(deps, body);
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('parseRegistrationRequest', () => {
  // RFC 7591 §3.1: the body is a JSON object of client metadata.
  it('should return the metadata of a JSON object body', () => {
    expect(parseRegistrationRequest(registrationDeps(), BODY)).toEqual({
      metadata: { redirect_uris: ['https://rp.example.com/callback'] },
    });
  });

  // RFC 7591 §2.3: the software statement travels apart from the plain metadata to the next step.
  it('should split a software_statement from the plain metadata', () => {
    const body = '{"redirect_uris":["https://rp.example.com/callback"],"software_statement":"a.b.c"}';

    expect(parseRegistrationRequest(registrationDeps(), body)).toEqual({
      metadata: { redirect_uris: ['https://rp.example.com/callback'] },
      softwareStatement: 'a.b.c',
    });
  });

  it('should reject a body that is not a JSON object with the error of the experimental validation', () => {
    const error = failureOf(registrationDeps(), '[]');

    expect(error).toMatchObject({
      name: 'ClientRegistrationError',
      error: 'invalid_client_metadata',
      errorDescription: 'request body must be a JSON object',
    });
  });

  // RFC 7591 §5: the body limit comes from the maxRegistrationBodyBytes setting.
  // The Content-Length the earlier step checked can lie, so the bytes of the body itself decide.
  it('should reject a body over maxRegistrationBodyBytes with invalid_client_metadata', () => {
    const error = failureOf(registrationDeps({ maxRegistrationBodyBytes: 32 }), BODY);

    expect(error).toMatchObject({
      name: 'ClientRegistrationError',
      error: 'invalid_client_metadata',
      errorDescription: 'request body must not exceed the configured maximum size',
    });
  });

  it('should read a body of exactly maxRegistrationBodyBytes', () => {
    const deps = registrationDeps({ maxRegistrationBodyBytes: BODY.length });

    expect(parseRegistrationRequest(deps, BODY)).toEqual({ metadata: { redirect_uris: ['https://rp.example.com/callback'] } });
  });

  // A body the handler could not read is not the client's mistake: a plain Error, which the endpoint answers with 500.
  it('should throw a plain Error when the body could not be read', () => {
    const error = failureOf(registrationDeps(), null);

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'Error', message: 'The body of the registration request could not be read' });
  });
});
