import type { TokenClientInfo } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { OTHER_CERTIFICATE, OTHER_CERTIFICATE_THUMBPRINT } from '../../../test-support/mtls.js';
import type { RegisteredClient } from '../../config.js';
import type { ClientCertificate } from './certificate.js';
import {
  CERTIFICATE_SUBJECT_METADATA,
  matchesRegisteredSubject,
  parseIpAddress,
  presentsRegisteredSubject,
  registeredCertificateSubjectOf,
} from './subject.js';
import type { SubjectAlternativeNames } from './x509.js';

/** A client of tls_client_auth with the members given. */
function clientWith(members: Partial<RegisteredClient> & { registrationMetadata?: Record<string, unknown> }): TokenClientInfo {
  return {
    clientId: 'pki-client',
    redirectUris: ['https://client.example.com/callback'],
    grantTypes: ['authorization_code'],
    tokenEndpointAuthMethods: ['tls_client_auth'],
    ...members,
  } as TokenClientInfo;
}

/** OTHER_CERTIFICATE as the reader of a terminator hands it over, its chain validated or not. */
function certificate(chainVerified: boolean, der: boolean = true): ClientCertificate {
  return {
    x5tS256: OTHER_CERTIFICATE_THUMBPRINT,
    chainVerified,
    ...(der ? { der: Uint8Array.from(atob(OTHER_CERTIFICATE), (char) => char.charCodeAt(0)) } : {}),
  };
}

/** The names of OTHER_CERTIFICATE. */
const NAMES: SubjectAlternativeNames = {
  dns: ['client.example.com', 'alt.example.com'],
  uri: ['https://client.example.com/id'],
  ip: [Uint8Array.of(192, 0, 2, 10), Uint8Array.of(0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1)],
  email: ['client@example.com'],
};

describe('CERTIFICATE_SUBJECT_METADATA', () => {
  // RFC 8705 §2.1.2: the client metadata of the subject alternative names.
  it('should name the four subject alternative name metadata of RFC 8705', () => {
    expect(CERTIFICATE_SUBJECT_METADATA.map((subject) => subject.metadata)).toEqual([
      'tls_client_auth_san_dns',
      'tls_client_auth_san_uri',
      'tls_client_auth_san_ip',
      'tls_client_auth_san_email',
    ]);
  });
});

describe('registeredCertificateSubjectOf', () => {
  it.each<[string, Partial<RegisteredClient>, { kind: string; value: string }]>([
    ['tlsClientAuthSanDns', { tlsClientAuthSanDns: 'client.example.com' }, { kind: 'dns', value: 'client.example.com' }],
    ['tlsClientAuthSanUri', { tlsClientAuthSanUri: 'https://client.example.com/id' }, { kind: 'uri', value: 'https://client.example.com/id' }],
    ['tlsClientAuthSanIp', { tlsClientAuthSanIp: '192.0.2.10' }, { kind: 'ip', value: '192.0.2.10' }],
    ['tlsClientAuthSanEmail', { tlsClientAuthSanEmail: 'client@example.com' }, { kind: 'email', value: 'client@example.com' }],
  ])('should return the subject a client registered as %s', (_name, members, expected) => {
    expect(registeredCertificateSubjectOf(clientWith(members))).toEqual(expected);
  });

  it.each<[string, { kind: string; value: string }]>([
    ['tls_client_auth_san_dns', { kind: 'dns', value: 'value' }],
    ['tls_client_auth_san_uri', { kind: 'uri', value: 'value' }],
    ['tls_client_auth_san_ip', { kind: 'ip', value: 'value' }],
    ['tls_client_auth_san_email', { kind: 'email', value: 'value' }],
  ])('should return the subject a dynamically registered client has as %s in its registered metadata', (name, expected) => {
    expect(registeredCertificateSubjectOf(clientWith({ registrationMetadata: { [name]: 'value' } }))).toEqual(expected);
  });

  // RFC 8705 §2.1.2: a client uses exactly one of the metadata.
  it('should return no subject for a client that registered none', () => {
    expect(registeredCertificateSubjectOf(clientWith({}))).toBeUndefined();
  });

  it('should return no subject for a client that registered two kinds', () => {
    const client = clientWith({ tlsClientAuthSanDns: 'client.example.com', tlsClientAuthSanEmail: 'client@example.com' });

    expect(registeredCertificateSubjectOf(client)).toBeUndefined();
  });

  it('should return no subject for a client with one kind as a member and another in its registered metadata', () => {
    const client = clientWith({ tlsClientAuthSanDns: 'client.example.com', registrationMetadata: { tls_client_auth_san_ip: '192.0.2.10' } });

    expect(registeredCertificateSubjectOf(client)).toBeUndefined();
  });

  it('should take the member when the registered metadata has the same kind', () => {
    const client = clientWith({ tlsClientAuthSanDns: 'client.example.com', registrationMetadata: { tls_client_auth_san_dns: 'other.example.com' } });

    expect(registeredCertificateSubjectOf(client)).toEqual({ kind: 'dns', value: 'client.example.com' });
  });

  it.each<[string, unknown]>([
    ['an empty string', ''],
    ['a number', 1],
    ['a list', ['client.example.com']],
  ])('should return no subject when the registered value is %s', (_name, value) => {
    expect(registeredCertificateSubjectOf(clientWith({ registrationMetadata: { tls_client_auth_san_dns: value } }))).toBeUndefined();
  });

  // The subject distinguished name is not compared: a client with only that has no subject.
  it('should not read tls_client_auth_subject_dn', () => {
    const client = clientWith({ registrationMetadata: { tls_client_auth_subject_dn: 'CN=client.example.com,O=Example Inc.,C=JP' } });

    expect(registeredCertificateSubjectOf(client)).toBeUndefined();
  });
});

describe('matchesRegisteredSubject', () => {
  // RFC 8705 §2.1.2: the value of an expected SAN entry of the kind.
  it.each<[string, { kind: 'dns' | 'uri' | 'ip' | 'email'; value: string }]>([
    ['the first dNSName', { kind: 'dns', value: 'client.example.com' }],
    ['another dNSName', { kind: 'dns', value: 'alt.example.com' }],
    ['the uniformResourceIdentifier', { kind: 'uri', value: 'https://client.example.com/id' }],
    ['the IPv4 iPAddress', { kind: 'ip', value: '192.0.2.10' }],
    ['the IPv6 iPAddress', { kind: 'ip', value: '2001:db8::1' }],
    ['the rfc822Name', { kind: 'email', value: 'client@example.com' }],
  ])('should match a subject that is %s of the certificate', (_name, subject) => {
    expect(matchesRegisteredSubject(subject, NAMES)).toBe(true);
  });

  // RFC 8705 §2.1.2 / RFC 5952 §8: IP addresses are compared in binary.
  it.each(['2001:DB8::1', '2001:db8:0:0:0:0:0:1', '2001:0db8:0000:0000:0000:0000:0000:0001', '2001:db8::0.0.0.1'])(
    'should match the IPv6 address written as %s',
    (value) => {
      expect(matchesRegisteredSubject({ kind: 'ip', value }, NAMES)).toBe(true);
    },
  );

  it.each<[string, { kind: 'dns' | 'uri' | 'ip' | 'email'; value: string }]>([
    ['a dNSName the certificate does not have', { kind: 'dns', value: 'other.example.com' }],
    ['a dNSName in another letter case', { kind: 'dns', value: 'Client.Example.com' }],
    ['a dNSName that is the start of one of the certificate', { kind: 'dns', value: 'client.example' }],
    ['a dNSName with a wildcard', { kind: 'dns', value: '*.example.com' }],
    ['a uniformResourceIdentifier with a trailing slash', { kind: 'uri', value: 'https://client.example.com/id/' }],
    ['an iPAddress the certificate does not have', { kind: 'ip', value: '192.0.2.11' }],
    ['an IPv4 address written as an IPv4-mapped IPv6 address', { kind: 'ip', value: '::ffff:192.0.2.10' }],
    ['an iPAddress that is not an address', { kind: 'ip', value: 'client.example.com' }],
    ['an rfc822Name the certificate does not have', { kind: 'email', value: 'other@example.com' }],
  ])('should not match %s', (_name, subject) => {
    expect(matchesRegisteredSubject(subject, NAMES)).toBe(false);
  });

  // The kinds are compared apart: the same text in an entry of another kind is not the subject.
  it.each<[string, { kind: 'dns' | 'uri' | 'ip' | 'email'; value: string }]>([
    ['a dNSName', { kind: 'dns', value: 'https://client.example.com/id' }],
    ['a uniformResourceIdentifier', { kind: 'uri', value: 'client.example.com' }],
    ['an rfc822Name', { kind: 'email', value: 'client.example.com' }],
    ['a dNSName', { kind: 'dns', value: '192.0.2.10' }],
  ])('should not match %s registered with the value of an entry of another kind', (_name, subject) => {
    expect(matchesRegisteredSubject(subject, NAMES)).toBe(false);
  });

  it('should not match any subject for a certificate without names', () => {
    expect(matchesRegisteredSubject({ kind: 'dns', value: 'client.example.com' }, { dns: [], uri: [], ip: [], email: [] })).toBe(false);
  });
});

describe('parseIpAddress', () => {
  it.each<[string, number[]]>([
    ['192.0.2.10', [192, 0, 2, 10]],
    ['0.0.0.0', [0, 0, 0, 0]],
    ['255.255.255.255', [255, 255, 255, 255]],
    ['2001:db8::1', [0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]],
    ['2001:DB8:0:0:0:0:0:1', [0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]],
    ['::', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    ['::1', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]],
    ['fe80::', [0xfe, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    ['1:2:3:4:5:6:7::', [0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7, 0, 0]],
    ['::ffff:192.0.2.10', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 192, 0, 2, 10]],
    ['64:ff9b:0:0:0:0:192.0.2.10', [0, 0x64, 0xff, 0x9b, 0, 0, 0, 0, 0, 0, 0, 0, 192, 0, 2, 10]],
  ])('should read %s', (text, bytes) => {
    expect(parseIpAddress(text)).toEqual(Uint8Array.from(bytes));
  });

  it.each([
    '',
    'client.example.com',
    '192.0.2',
    '192.0.2.10.1',
    '192.0.2.256',
    '192.0.2.010',
    '192.0.2.-1',
    '192.0.2.1e1',
    ' 192.0.2.10',
    '192.0.2.10/32',
    '1:2:3:4:5:6:7',
    '1:2:3:4:5:6:7:8:9',
    '1:2:3:4:5:6:7:8::',
    '1::2::3',
    ':::',
    ':1:2:3:4:5:6:7',
    '2001:db8::12345',
    '2001:db8::g',
    '[2001:db8::1]',
    'fe80::1%eth0',
    '192.0.2.10::1',
    '::192.0.2.10:1',
    '::192.0.2.256',
  ])('should not read %j', (text) => {
    expect(parseIpAddress(text)).toBeUndefined();
  });
});

describe('presentsRegisteredSubject', () => {
  // RFC 8705 §2.1: authenticated when the subject of a validated certificate is the one the client registered.
  it('should return true for a certificate with a validated chain and the registered subject', () => {
    expect(presentsRegisteredSubject(clientWith({ tlsClientAuthSanDns: 'client.example.com' }), certificate(true))).toBe(true);
  });

  // RFC 8705 §2.1: the method relies on a validated certificate chain.
  it('should return false for a certificate whose chain was not validated, although it has the registered subject', () => {
    expect(presentsRegisteredSubject(clientWith({ tlsClientAuthSanDns: 'client.example.com' }), certificate(false))).toBe(false);
  });

  it('should return false for a certificate that does not have the registered subject', () => {
    expect(presentsRegisteredSubject(clientWith({ tlsClientAuthSanDns: 'other.example.com' }), certificate(true))).toBe(false);
  });

  // RFC 8705 §2.1.2: exactly one subject.
  it('should return false for a client that registered no subject', () => {
    expect(presentsRegisteredSubject(clientWith({}), certificate(true))).toBe(false);
  });

  it('should return false for a client that registered two subjects, although the certificate has both', () => {
    const client = clientWith({ tlsClientAuthSanDns: 'client.example.com', tlsClientAuthSanEmail: 'client@example.com' });

    expect(presentsRegisteredSubject(client, certificate(true))).toBe(false);
  });

  it('should return false when the reader of the certificate does not hand its DER over', () => {
    expect(presentsRegisteredSubject(clientWith({ tlsClientAuthSanDns: 'client.example.com' }), certificate(true, false))).toBe(false);
  });
});
