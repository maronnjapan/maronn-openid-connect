import type { TokenClientInfo } from '../../core/index.js';
import type { RegisteredClient } from '../../config.js';
import type { ClientCertificate } from './certificate.js';
import { MtlsError } from './errors.js';

const CERTIFICATE_THUMBPRINT_MEMBER = 'x5t#S256';

export type CertificateConfirmation = {
  'x5t#S256': string;
};

export function buildCertificateConfirmation(x5tS256: string): CertificateConfirmation {
  return { [CERTIFICATE_THUMBPRINT_MEMBER]: x5tS256 };
}

export function readCertificateThumbprint(record: unknown): string | undefined {
  if (typeof record !== 'object' || record === null) return undefined;
  const cnf = (record as { cnf?: unknown }).cnf;
  if (typeof cnf !== 'object' || cnf === null) return undefined;
  const thumbprint = (cnf as Record<string, unknown>)[CERTIFICATE_THUMBPRINT_MEMBER];
  return typeof thumbprint === 'string' ? thumbprint : undefined;
}

export function tlsClientCertificateBoundAccessTokensOf(client: TokenClientInfo): boolean {
  const { tlsClientCertificateBoundAccessTokens, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  return (
    tlsClientCertificateBoundAccessTokens === true ||
    registrationMetadata?.tls_client_certificate_bound_access_tokens === true
  );
}

export function rejectDpopProofOfCertificateBoundClient(dpop: string | null): void {
  if (dpop !== null) {
    throw new MtlsError('invalid_request', 'This client is registered for certificate-bound access tokens and must not send a DPoP proof');
  }
}

export function requireClientCertificate(certificate: ClientCertificate | undefined): ClientCertificate {
  if (certificate === undefined) {
    throw new MtlsError('invalid_request', 'This client must present its client certificate with every token request');
  }
  return certificate;
}

export function validateCertificateBoundAccessToken(
  boundThumbprint: string | undefined,
  certificate: ClientCertificate | undefined,
): void {
  if (boundThumbprint === undefined) return;
  if (certificate === undefined) {
    throw new MtlsError('invalid_token', 'The access token is bound to a client certificate, but no client certificate was presented');
  }
  if (certificate.x5tS256 !== boundThumbprint) {
    throw new MtlsError('invalid_token', 'The access token is bound to a different client certificate');
  }
}

export function selectCertificateRefreshTokenConfirmation(
  publicClient: boolean,
  confirmation: CertificateConfirmation,
): CertificateConfirmation | undefined {
  return publicClient ? confirmation : undefined;
}

export function validateCertificateBoundRefreshToken(
  boundThumbprint: string | undefined,
  certificate: ClientCertificate | undefined,
): void {
  if (boundThumbprint === undefined) return;
  if (certificate === undefined) {
    throw new MtlsError('invalid_grant', 'The refresh token is bound to a client certificate, but no client certificate was presented');
  }
  if (certificate.x5tS256 !== boundThumbprint) {
    throw new MtlsError('invalid_grant', 'The refresh token is bound to a different client certificate');
  }
}
