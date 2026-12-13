import { describe, expect, it } from 'vitest';
import { omitEmptyArrays } from './omit-empty-arrays.js';

describe('omitEmptyArrays', () => {
  // RFC 8414 §3.2: claims with zero elements are omitted from the response.
  it('should leave out the members whose value is an array of zero elements', () => {
    expect(
      omitEmptyArrays({
        issuer: 'https://op.example.com',
        request_object_signing_alg_values_supported: [],
        scopes_supported: ['openid'],
      }),
    ).toEqual({ issuer: 'https://op.example.com', scopes_supported: ['openid'] });
  });

  it('should keep the members that are not arrays, false and empty strings included', () => {
    const metadata = { request_uri_parameter_supported: false, service_documentation: '', claims_parameter_supported: true };

    expect(omitEmptyArrays(metadata)).toEqual(metadata);
  });

  it('should not change the metadata it is given', () => {
    const metadata = { issuer: 'https://op.example.com', grant_types_supported: [] };

    omitEmptyArrays(metadata);

    expect(metadata).toEqual({ issuer: 'https://op.example.com', grant_types_supported: [] });
  });
});
