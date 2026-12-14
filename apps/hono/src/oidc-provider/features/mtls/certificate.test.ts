import { certificatePolicy } from './certificate.js';
import { describe, expect, it } from 'vitest';
import {
  OTHER_CERTIFICATE,
  OTHER_CERTIFICATE_THUMBPRINT,
  RFC9440_CERTIFICATE,
  RFC9440_CERTIFICATE_THUMBPRINT,
  clientCertHeader,
} from '../../../test-support/mtls.js';
import { certificateThumbprintOf, decodeClientCertHeader, readClientCertificate } from './certificate.js';

describe('readClientCertificate', () => {
  it('should require explicit trust in the proxy before treating a leaf as verified', async () => {
    const input = { clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null };
    expect((await readClientCertificate(input))?.chainVerified).toBe(false);
    certificatePolicy.trustVerifiedClientCert = true;
    try {
      expect((await readClientCertificate(input))?.chainVerified).toBe(true);
      expect(await readClientCertificate({ ...input, clientCert: null })).toBeUndefined();
    } finally {
      certificatePolicy.trustVerifiedClientCert = false;
    }
  });

  // RFC 9440 §2.2 (its example is Figure 2 of Appendix A) / RFC 8705 §3.1: the SHA-256 of the DER of the certificate, base64url without padding.
  it('should read the certificate of the Client-Cert header of RFC 9440 Figure 2 and give the SHA-256 of its DER as x5tS256', async () => {
    const certificate = await readClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null });

    expect(certificate?.x5tS256).toBe(RFC9440_CERTIFICATE_THUMBPRINT);
  });

  // RFC 8705 §2.1: tls_client_auth reads the subject alternative names from the certificate itself.
  it('should give the DER of the certificate as der', async () => {
    const certificate = await readClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: null });

    expect(certificate?.der).toEqual(Uint8Array.from(atob(RFC9440_CERTIFICATE), (char) => char.charCodeAt(0)));
  });

  // The x5tS256 is of the certificate itself, self-signed or not.
  it('should give the SHA-256 of a self-signed certificate as x5tS256', async () => {
    const certificate = await readClientCertificate({ clientCert: clientCertHeader(OTHER_CERTIFICATE), dpop: null });

    expect(certificate?.x5tS256).toBe(OTHER_CERTIFICATE_THUMBPRINT);
  });

  // RFC 9440 has no way to tell whether the terminator validated the chain.
  it('should never say the chain was verified', async () => {
    const certificate = await readClientCertificate({ clientCert: clientCertHeader(OTHER_CERTIFICATE), dpop: null });

    expect(certificate?.chainVerified).toBe(false);
  });

  it('should give no certificate when the request has no Client-Cert header', async () => {
    const certificate = await readClientCertificate({ clientCert: null, dpop: null });

    expect(certificate).toBeUndefined();
  });

  it.each([
    ['empty', ''],
    ['not between colons', RFC9440_CERTIFICATE],
    ['an empty Byte Sequence', '::'],
    ['not base64', ':not base64!:'],
    ['base64 of a wrong length', ':abcde:'],
    ['two certificates', `${clientCertHeader(RFC9440_CERTIFICATE)}, ${clientCertHeader(OTHER_CERTIFICATE)}`],
    ['a PEM certificate, URL-encoded', '-----BEGIN%20CERTIFICATE-----%0AMIIB%0A-----END%20CERTIFICATE-----'],
  ])('should give no certificate when the Client-Cert header is %s', async (_name, value) => {
    const certificate = await readClientCertificate({ clientCert: value, dpop: null });

    expect(certificate).toBeUndefined();
  });

  it('should read the certificate whether or not the request has a DPoP header', async () => {
    const certificate = await readClientCertificate({ clientCert: clientCertHeader(RFC9440_CERTIFICATE), dpop: 'a.b.c' });

    expect(certificate?.x5tS256).toBe(RFC9440_CERTIFICATE_THUMBPRINT);
  });
});

describe('decodeClientCertHeader', () => {
  // RFC 8941 §3.3.5: a Byte Sequence is base64 between two colons.
  it('should give the bytes between the colons', () => {
    const der = decodeClientCertHeader(':AQID:');

    expect([...(der ?? [])]).toEqual([1, 2, 3]);
  });

  it('should ignore whitespace around the value', () => {
    const der = decodeClientCertHeader('  :AQID:  ');

    expect([...(der ?? [])]).toEqual([1, 2, 3]);
  });

  it('should give nothing without a header', () => {
    expect(decodeClientCertHeader(null)).toBeUndefined();
  });
});

describe('certificateThumbprintOf', () => {
  // RFC 8705 §3.1: no padding, no line breaks, no whitespace.
  it('should give 43 base64url characters without padding', async () => {
    const thumbprint = await certificateThumbprintOf(new Uint8Array([0x30, 0x00]));

    expect(thumbprint).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
