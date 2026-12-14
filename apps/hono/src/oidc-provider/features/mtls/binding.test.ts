import type { TokenClientInfo } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import {
  buildCertificateConfirmation,
  readCertificateThumbprint,
  rejectDpopProofOfCertificateBoundClient,
  requireClientCertificate,
  selectCertificateRefreshTokenConfirmation,
  tlsClientCertificateBoundAccessTokensOf,
  validateCertificateBoundAccessToken,
  validateCertificateBoundRefreshToken,
} from './binding.js';
import { MtlsError } from './errors.js';

const THUMBPRINT = 'v68ffgcPn6jdYpBfFY2nP4ShE2Yk-6_Mk5PI9yh6aes';
const OTHER_THUMBPRINT = '4GvzfUM6j13TgoJVGenKXey4gXXs9oUtu5Fw7-Mi7x4';

/** A client as the token endpoint reads it, with the members a feature added. */
function clientOf(members: Record<string, unknown>): TokenClientInfo {
  return { clientId: 'client-1', ...members } as unknown as TokenClientInfo;
}

/** The error a function throws, or undefined when it returns. */
function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('buildCertificateConfirmation', () => {
  // RFC 8705 §3.1: the x5t#S256 confirmation method member.
  it('should give the cnf value with the thumbprint as x5t#S256', () => {
    expect(buildCertificateConfirmation(THUMBPRINT)).toEqual({ 'x5t#S256': THUMBPRINT });
  });
});

describe('readCertificateThumbprint', () => {
  it('should give the x5t#S256 of the cnf of a record', () => {
    expect(readCertificateThumbprint({ cnf: { 'x5t#S256': THUMBPRINT } })).toBe(THUMBPRINT);
  });

  it.each([
    ['no cnf', {}],
    ['a cnf of DPoP', { cnf: { jkt: 'jkt-1' } }],
    ['an x5t#S256 that is not a string', { cnf: { 'x5t#S256': 1 } }],
    ['a cnf that is not an object', { cnf: 'x5t#S256' }],
    ['null', null],
    ['undefined', undefined],
  ])('should give nothing for %s', (_name, record) => {
    expect(readCertificateThumbprint(record)).toBeUndefined();
  });
});

describe('tlsClientCertificateBoundAccessTokensOf', () => {
  // RFC 8705 §3.4: "If omitted, the default value is false".
  it.each([
    ['the member of a statically registered client is true', { tlsClientCertificateBoundAccessTokens: true }, true],
    ['the registered metadata of a dynamically registered client is true', { registrationMetadata: { tls_client_certificate_bound_access_tokens: true } }, true],
    ['the member is false', { tlsClientCertificateBoundAccessTokens: false }, false],
    ['the registered metadata is false', { registrationMetadata: { tls_client_certificate_bound_access_tokens: false } }, false],
    ['the client registered neither', {}, false],
    ['the member is the string "true"', { tlsClientCertificateBoundAccessTokens: 'true' }, false],
    ['the registered metadata is the string "true"', { registrationMetadata: { tls_client_certificate_bound_access_tokens: 'true' } }, false],
  ])('should say %s: %s', (_name, members, expected) => {
    expect(tlsClientCertificateBoundAccessTokensOf(clientOf(members))).toBe(expected);
  });
});

describe('rejectDpopProofOfCertificateBoundClient', () => {
  it('should accept a request without a DPoP header', () => {
    expect(thrownBy(() => rejectDpopProofOfCertificateBoundClient(null))).toBeUndefined();
  });

  it.each([
    ['a DPoP proof', 'a.b.c'],
    ['an empty DPoP header', ''],
  ])('should reject a request with %s as invalid_request', (_name, dpop) => {
    const error = thrownBy(() => rejectDpopProofOfCertificateBoundClient(dpop));

    expect(error).toBeInstanceOf(MtlsError);
    expect((error as MtlsError).error).toBe('invalid_request');
  });
});

describe('requireClientCertificate', () => {
  it('should give the certificate of the request', () => {
    const certificate = { x5tS256: THUMBPRINT, chainVerified: false };

    expect(requireClientCertificate(certificate)).toBe(certificate);
  });

  // RFC 8705 §3.4: the authorization server may return an error to a bound client on a non-mutual-TLS connection.
  it('should reject a request without a certificate as invalid_request', () => {
    const error = thrownBy(() => requireClientCertificate(undefined));

    expect(error).toBeInstanceOf(MtlsError);
    expect((error as MtlsError).error).toBe('invalid_request');
  });
});

describe('validateCertificateBoundAccessToken', () => {
  it('should accept the certificate the token is bound to', () => {
    expect(thrownBy(() => validateCertificateBoundAccessToken(THUMBPRINT, { x5tS256: THUMBPRINT, chainVerified: false }))).toBeUndefined();
  });

  it.each([
    ['without a certificate', undefined],
    ['with a certificate', { x5tS256: THUMBPRINT, chainVerified: false }],
  ])('should check nothing for a token that is not bound to a certificate, %s', (_name, certificate) => {
    expect(thrownBy(() => validateCertificateBoundAccessToken(undefined, certificate))).toBeUndefined();
  });

  // RFC 8705 §3: "If they do not match, the resource access attempt MUST be rejected ... invalid_token".
  it.each([
    ['no certificate', undefined],
    ['another certificate', { x5tS256: OTHER_THUMBPRINT, chainVerified: true }],
  ])('should reject a bound token presented with %s as invalid_token', (_name, certificate) => {
    const error = thrownBy(() => validateCertificateBoundAccessToken(THUMBPRINT, certificate));

    expect(error).toBeInstanceOf(MtlsError);
    expect((error as MtlsError).error).toBe('invalid_token');
  });
});

describe('selectCertificateRefreshTokenConfirmation', () => {
  // RFC 8705 §4: "it SHOULD also bind the refresh token to the respective certificate".
  it('should give the confirmation of the certificate for a public client', () => {
    expect(selectCertificateRefreshTokenConfirmation(true, { 'x5t#S256': THUMBPRINT })).toEqual({ 'x5t#S256': THUMBPRINT });
  });

  // The refresh token of a confidential client is bound to the client by its authentication.
  it('should give nothing for a confidential client', () => {
    expect(selectCertificateRefreshTokenConfirmation(false, { 'x5t#S256': THUMBPRINT })).toBeUndefined();
  });
});

describe('validateCertificateBoundRefreshToken', () => {
  it('should accept the certificate the refresh token is bound to', () => {
    expect(thrownBy(() => validateCertificateBoundRefreshToken(THUMBPRINT, { x5tS256: THUMBPRINT, chainVerified: false }))).toBeUndefined();
  });

  it.each([
    ['without a certificate', undefined],
    ['with a certificate', { x5tS256: THUMBPRINT, chainVerified: false }],
  ])('should check nothing for a refresh token that is not bound to a certificate, %s', (_name, certificate) => {
    expect(thrownBy(() => validateCertificateBoundRefreshToken(undefined, certificate))).toBeUndefined();
  });

  // RFC 8705 §4: "check the binding when the refresh token is presented to get new access tokens".
  it.each([
    ['no certificate', undefined, 'The refresh token is bound to a client certificate, but no client certificate was presented'],
    ['another certificate', { x5tS256: OTHER_THUMBPRINT, chainVerified: true }, 'The refresh token is bound to a different client certificate'],
  ])('should reject a bound refresh token presented with %s as invalid_grant', (_name, certificate, description) => {
    const error = thrownBy(() => validateCertificateBoundRefreshToken(THUMBPRINT, certificate));

    expect(error).toBeInstanceOf(MtlsError);
    expect([(error as MtlsError).error, (error as MtlsError).errorDescription]).toEqual(['invalid_grant', description]);
  });
});
