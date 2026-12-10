/**
 * Helpers for the tests of the mtls extension: client certificates as a TLS
 * terminating reverse proxy hands them over in the Client-Cert header
 * (RFC 9440 §2.2), with the SHA-256 the provider computes from them.
 */

/** The certificate of the Client-Cert header of RFC 9440 Figure 2 (subject CN=BC, SAN rfc822Name bdc@example.com), DER in base64. */
export const RFC9440_CERTIFICATE =
  'MIIBqDCCAU6gAwIBAgIBBzAKBggqhkjOPQQDAjA6MRswGQYDVQQKDBJMZXQncyBBdXRoZW50aWNhdGUxGzAZBgNVBAMMEkxBIEludGVybWVkaWF0ZSBDQTAeFw0yMDAxMTQyMjU1MzNaFw0yMTAxMjMyMjU1MzNaMA0xCzAJBgNVBAMMAkJDMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE8YnXXfaUgmnMtOXU/IncWalRhebrXmckC8vdgJ1p5Be5F/3YC8OthxM4+k1M6aEAEFcGzkJiNy6J84y7uzo9M6NyMHAwCQYDVR0TBAIwADAfBgNVHSMEGDAWgBRm3WjLa38lbEYCuiCPct0ZaSED2DAOBgNVHQ8BAf8EBAMCBsAwEwYDVR0lBAwwCgYIKwYBBQUHAwIwHQYDVR0RAQH/BBMwEYEPYmRjQGV4YW1wbGUuY29tMAoGCCqGSM49BAMCA0gAMEUCIBHda/r1vaL6G3VliL4/Di6YK0Q6bMjeSkC3dFCOOB8TAiEAx/kHSB4urmiZ0NX5r5XarmPk0wmuydBVoU4hBVZ1yhk=';
/** The SHA-256 of the DER of RFC9440_CERTIFICATE, base64url without padding: its x5t#S256 (RFC 8705 §3.1). */
export const RFC9440_CERTIFICATE_THUMBPRINT = 'v68ffgcPn6jdYpBfFY2nP4ShE2Yk-6_Mk5PI9yh6aes';

/**
 * Another certificate, self-signed (subject CN=client.example.com,O=Example Inc.,C=JP), DER in base64.
 * Its subjectAltName has DNS client.example.com and alt.example.com, URI https://client.example.com/id,
 * IP 192.0.2.10 and 2001:db8::1, and email client@example.com.
 */
export const OTHER_CERTIFICATE =
  'MIICVTCCAfygAwIBAgIUa6z2pkgwNBTF2Veya5/kLgX2MsowCgYIKoZIzj0EAwIwQTEbMBkGA1UEAwwSY2xpZW50LmV4YW1wbGUuY29tMRUwEwYDVQQKDAxFeGFtcGxlIEluYy4xCzAJBgNVBAYTAkpQMCAXDTI2MTIxMDAzMjMxMFoYDzIxMjYxMTE2MDMyMzEwWjBBMRswGQYDVQQDDBJjbGllbnQuZXhhbXBsZS5jb20xFTATBgNVBAoMDEV4YW1wbGUgSW5jLjELMAkGA1UEBhMCSlAwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAATo9T9AOlvIWj3Uru48OzykWB+f3elrbDT7uW3y77hWu5JjChgVtvUD+sARcHNeeZ1pn5oL/G9+1DZsJJi5GVMbo4HPMIHMMB0GA1UdDgQWBBQCJj47glAGKcg/Q9kvDMVPK1w5fDAfBgNVHSMEGDAWgBQCJj47glAGKcg/Q9kvDMVPK1w5fDAPBgNVHRMBAf8EBTADAQH/MHkGA1UdEQRyMHCCEmNsaWVudC5leGFtcGxlLmNvbYIPYWx0LmV4YW1wbGUuY29thh1odHRwczovL2NsaWVudC5leGFtcGxlLmNvbS9pZIcEwAACCocQIAENuAAAAAAAAAAAAAAAAYESY2xpZW50QGV4YW1wbGUuY29tMAoGCCqGSM49BAMCA0cAMEQCICS0FxTZlDwc5JENnW/dB2ULHjPRRJ0C5OShBQARj8GRAiAFiTP1JjDdEuZwvlBZh5z6F2WB8nS4KV7NDdmQU1wYUQ==';
/** The SHA-256 of the DER of OTHER_CERTIFICATE, base64url without padding. */
export const OTHER_CERTIFICATE_THUMBPRINT = '4GvzfUM6j13TgoJVGenKXey4gXXs9oUtu5Fw7-Mi7x4';

/** The value of the Client-Cert header for a certificate (DER in base64): a Byte Sequence (RFC 9440 §2.1). */
export function clientCertHeader(certificate: string): string {
  return `:${certificate}:`;
}
