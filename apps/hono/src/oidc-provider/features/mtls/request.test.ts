import { describe, expect, it } from 'vitest';
import { mtlsRequestOf } from './request.js';
import { certificatePolicy, readClientCertificate } from './certificate.js';
import { presentsRegisteredSubject } from './subject.js';

describe('mtlsRequestOf', () => {
  // RFC 9440 §2.2: the TLS terminator puts the certificate of the handshake into Client-Cert.
  it('should take the Client-Cert header and the DPoP header out of the request', () => {
    const request = new Request('https://op.example.com/token', { method: 'POST', headers: { 'Client-Cert': ':AQID:', DPoP: 'a.b.c' } });

    expect(mtlsRequestOf(request)).toEqual({ clientCert: ':AQID:', dpop: 'a.b.c' });
  });

  it('should give null for the headers the request does not have', () => {
    const request = new Request('https://op.example.com/token', { method: 'POST' });

    expect(mtlsRequestOf(request)).toEqual({ clientCert: null, dpop: null });
  });
});

describe('mtlsRequestOf on Cloudflare Workers', () => {
  const auth = {
    certPresented: '1', certVerified: 'SUCCESS', certRevoked: '0',
    certFingerprintSHA256: 'ff'.repeat(32), certSubjectDNRFC2253: 'CN=test',
  };

  /** Simulate only the trusted runtime metadata and an untrusted header. */
  async function read(metadata?: Partial<typeof auth>) {
    const request = Object.assign(new Request('https://op.example.com/token', { headers: { 'Client-Cert': ':AQID:' } }),
      { cf: { tlsClientAuth: metadata } });
    certificatePolicy.source = 'cloudflare';
    try {
      return await readClientCertificate(mtlsRequestOf(request));
    } finally {
      certificatePolicy.source = 'client-cert';
    }
  }

  it.each([undefined, {}, { ...auth, certVerified: 'FAILED' }, { ...auth, certRevoked: '1' },
    { ...auth, certPresented: '0' }, { ...auth, certFingerprintSHA256: 'bad' }])(
    'should not fall back to Client-Cert with metadata %s', async metadata => {
      expect(await read(metadata)).toBeUndefined();
    },
  );

  it('should bind to the verified SHA-256 and accept only the registered subject', async () => {
    const certificate = (await read(auth))!;
    const client = { clientId: 'test', tlsClientAuthSubjectDn: 'CN=test' };
    expect(certificate.x5tS256).toBe('_'.repeat(42) + '8');
    expect(presentsRegisteredSubject(client, certificate)).toBe(true);
    expect(presentsRegisteredSubject(client, { ...certificate, subjectDn: 'CN=other' })).toBe(false);
    expect(presentsRegisteredSubject(client, { ...certificate, chainVerified: false })).toBe(false);
    const ambiguous = { ...client, tlsClientAuthSanDns: 'dns.example' };
    expect(presentsRegisteredSubject(ambiguous, certificate)).toBe(false);
  });
});
