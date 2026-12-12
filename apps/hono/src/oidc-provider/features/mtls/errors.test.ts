import { describe, expect, it } from 'vitest';
import { MtlsError, isMtlsError } from './errors.js';

describe('MtlsError', () => {
  it('should carry the OAuth error code and the description to answer with', () => {
    const error = new MtlsError('invalid_token', 'The access token is bound to a different client certificate');

    expect({ name: error.name, error: error.error, errorDescription: error.errorDescription, message: error.message }).toEqual({
      name: 'MtlsError',
      error: 'invalid_token',
      errorDescription: 'The access token is bound to a different client certificate',
      message: 'The access token is bound to a different client certificate',
    });
  });
});

describe('isMtlsError', () => {
  it('should recognize an MtlsError', () => {
    expect(isMtlsError(new MtlsError('invalid_request', 'no certificate'))).toBe(true);
  });

  // RFC 8705 §4: a refresh token bound to a certificate, presented without it.
  it('should recognize the invalid_grant failure of a bound refresh token', () => {
    expect(isMtlsError({ name: 'MtlsError', error: 'invalid_grant', errorDescription: 'another certificate' })).toBe(true);
  });

  // A copy of the module (a bundle that duplicated it) throws an error of another class.
  it('should recognize the error of another copy of the module by its shape', () => {
    expect(isMtlsError({ name: 'MtlsError', error: 'invalid_token', errorDescription: 'another certificate' })).toBe(true);
  });

  it.each([
    ['an Error', new Error('invalid_request')],
    ['an error code of another check', { name: 'MtlsError', error: 'invalid_dpop_proof', errorDescription: 'x' }],
    ['an error of another name', { name: 'DpopError', error: 'invalid_request', errorDescription: 'x' }],
    ['no description', { name: 'MtlsError', error: 'invalid_request' }],
    ['null', null],
    ['a string', 'invalid_request'],
  ])('should not recognize %s', (_name, value) => {
    expect(isMtlsError(value)).toBe(false);
  });
});
