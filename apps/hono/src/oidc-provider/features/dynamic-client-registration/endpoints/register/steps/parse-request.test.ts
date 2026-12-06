import { describe, expect, it } from 'vitest';
import {
  dynamicClientRegistrationConfig,
  extendDynamicClientRegistrationConfig,
  type DynamicClientRegistrationConfig,
} from '../../../config.js';
import { parseRegistrationRequest } from './parse-request.js';

const BODY = '{"redirect_uris":["https://rp.example.com/callback"]}';

/** The dependencies the step reads: the registration settings, with the given changes. */
function registrationDependencies(settings: Partial<DynamicClientRegistrationConfig> = {}) {
  return { dynamicClientRegistrationConfig: extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, settings) };
}

describe('parseRegistrationRequest', () => {
  // RFC 7591 §3.1: the metadata is the JSON object of the body.
  it('should return the metadata of a JSON body', () => {
    expect(parseRegistrationRequest(registrationDependencies(), { body: BODY })).toEqual({
      metadata: { redirect_uris: ['https://rp.example.com/callback'] },
    });
  });

  // RFC 7591 §2.3: the software statement travels apart from the plain metadata to the next step.
  it('should split a software_statement from the plain metadata', () => {
    const registration = parseRegistrationRequest(registrationDependencies(), {
      body: '{"redirect_uris":["https://rp.example.com/callback"],"software_statement":"a.b.c"}',
    });

    expect(registration).toEqual({
      metadata: { redirect_uris: ['https://rp.example.com/callback'] },
      softwareStatement: 'a.b.c',
    });
  });

  it('should reject a body that is not a JSON object with the error of the experimental validation', () => {
    expect(() => parseRegistrationRequest(registrationDependencies(), { body: '[]' })).toThrow(
      expect.objectContaining({
        name: 'ClientRegistrationError',
        error: 'invalid_client_metadata',
        errorDescription: 'request body must be a JSON object',
      }),
    );
  });

  // RFC 7591 §5: the body limit comes from the maxRegistrationBodyBytes setting, and the byte count of the body is the check that cannot be faked.
  it('should reject a body over maxRegistrationBodyBytes with invalid_client_metadata', () => {
    expect(() => parseRegistrationRequest(registrationDependencies({ maxRegistrationBodyBytes: 32 }), { body: BODY })).toThrow(
      expect.objectContaining({
        name: 'ClientRegistrationError',
        error: 'invalid_client_metadata',
        errorDescription: 'request body must not exceed the configured maximum size',
      }),
    );
  });

  it('should read a body of exactly maxRegistrationBodyBytes', () => {
    expect(parseRegistrationRequest(registrationDependencies({ maxRegistrationBodyBytes: BODY.length }), { body: BODY })).toEqual({
      metadata: { redirect_uris: ['https://rp.example.com/callback'] },
    });
  });

  // A body the OP cannot read is its own failure: respondRegistrationError() answers it with 500 server_error.
  it('should fail with an error that is not a registration error when the body could not be read', () => {
    let failure: unknown;
    try {
      parseRegistrationRequest(registrationDependencies(), { body: null });
    } catch (error) {
      failure = error;
    }

    expect(failure).toEqual(new Error('The body of the registration request could not be read'));
    expect((failure as Error).name).toBe('Error');
  });
});
