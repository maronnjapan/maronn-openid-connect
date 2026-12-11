import { describe, expect, it } from 'vitest';
import { OTHER_CERTIFICATE, RFC9440_CERTIFICATE } from '../../../test-support/mtls.js';
import { readSubjectAlternativeNames, sameBytes } from './x509.js';

const NO_NAMES = { dns: [], uri: [], ip: [], email: [] };

/** The bytes of a certificate of the test support (DER in base64). */
function derOf(certificate: string): Uint8Array {
  return Uint8Array.from(atob(certificate), (char) => char.charCodeAt(0));
}

/** One element of DER: the tag, the length and the content (ITU-T X.690). */
function element(tag: number, ...content: readonly (readonly number[])[]): number[] {
  const bytes = content.flat();
  const length = bytes.length < 0x80 ? [bytes.length] : bytes.length < 0x100 ? [0x81, bytes.length] : [0x82, bytes.length >> 8, bytes.length & 0xff];
  return [tag, ...length, ...bytes];
}

/** The bytes of an ASCII text. */
function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

/** The OBJECT IDENTIFIER of subjectAltName, 2.5.29.17 (RFC 5280 §4.2.1.6). */
const SUBJECT_ALT_NAME = element(0x06, [0x55, 0x1d, 0x11]);
/** The OBJECT IDENTIFIER of keyUsage, 2.5.29.15 (RFC 5280 §4.2.1.3). */
const KEY_USAGE = element(0x06, [0x55, 0x1d, 0x0f]);

/** A subjectAltName extension with the GeneralName elements (RFC 5280 §4.2.1.6). */
function subjectAltName(...names: readonly (readonly number[])[]): number[] {
  return element(0x30, SUBJECT_ALT_NAME, element(0x04, element(0x30, ...names)));
}

/** A TBSCertificate with a serial number and the members given, which the walk passes over. */
function tbsCertificate(...members: readonly (readonly number[])[]): number[] {
  return element(0x30, element(0x02, [1]), ...members);
}

/** A Certificate around a TBSCertificate, with an empty signature algorithm and signature. */
function certificateOf(tbs: readonly number[]): Uint8Array {
  return Uint8Array.from(element(0x30, tbs, element(0x30), element(0x03, [0])));
}

/** A certificate whose extensions are the ones given. */
function certificateWith(...extensions: readonly (readonly number[])[]): Uint8Array {
  return certificateOf(tbsCertificate(element(0xa3, element(0x30, ...extensions))));
}

describe('readSubjectAlternativeNames', () => {
  // RFC 5280 §4.2.1.6: dNSName [2], uniformResourceIdentifier [6], iPAddress [7] and rfc822Name [1].
  it('should read the four kinds of name of a certificate', () => {
    const names = readSubjectAlternativeNames(derOf(OTHER_CERTIFICATE));

    expect(names).toEqual({
      dns: ['client.example.com', 'alt.example.com'],
      uri: ['https://client.example.com/id'],
      ip: [Uint8Array.of(192, 0, 2, 10), Uint8Array.of(0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1)],
      email: ['client@example.com'],
    });
  });

  // RFC 9440 Figure 2: its subjectAltName is critical, so the extension has a BOOLEAN before its value.
  it('should read the names of a critical subjectAltName extension', () => {
    const names = readSubjectAlternativeNames(derOf(RFC9440_CERTIFICATE));

    expect(names).toEqual({ ...NO_NAMES, email: ['bdc@example.com'] });
  });

  it('should read the names among other extensions', () => {
    const certificate = certificateWith(
      element(0x30, KEY_USAGE, element(0x01, [0xff]), element(0x04, [3, 2, 7, 0x80])),
      subjectAltName(element(0x82, ascii('client.example.com'))),
    );

    expect(readSubjectAlternativeNames(certificate)).toEqual({ ...NO_NAMES, dns: ['client.example.com'] });
  });

  // RFC 5280 §4.2.1.6: otherName [0], directoryName [4] and registeredID [8] are not compared.
  it('should pass over the kinds of name it does not compare', () => {
    const certificate = certificateWith(
      subjectAltName(
        element(0xa0, element(0x06, [0x2a, 0x03]), element(0xa0, element(0x0c, ascii('other')))),
        element(0xa4, element(0x30)),
        element(0x88, [0x2a, 0x03]),
        element(0x86, ascii('urn:example:client')),
      ),
    );

    expect(readSubjectAlternativeNames(certificate)).toEqual({ ...NO_NAMES, uri: ['urn:example:client'] });
  });

  // RFC 5280 §4.2.1.6: the names are IA5String, so ASCII only.
  it('should pass over a name with a byte that is not ASCII', () => {
    const certificate = certificateWith(
      subjectAltName(element(0x82, [...ascii('client'), 0xc3, 0xa9]), element(0x82, ascii('alt.example.com'))),
    );

    expect(readSubjectAlternativeNames(certificate).dns).toEqual(['alt.example.com']);
  });

  // RFC 5280 §4.2.1.6: an iPAddress is 4 octets for IPv4 and 16 for IPv6.
  it('should pass over an iPAddress that is neither 4 nor 16 bytes', () => {
    const certificate = certificateWith(
      subjectAltName(element(0x87, [192, 0, 2]), element(0x87, [192, 0, 2, 10, 0]), element(0x87, [192, 0, 2, 10])),
    );

    expect(readSubjectAlternativeNames(certificate).ip).toEqual([Uint8Array.of(192, 0, 2, 10)]);
  });

  it('should give no names for a certificate without extensions', () => {
    expect(readSubjectAlternativeNames(certificateOf(tbsCertificate()))).toEqual(NO_NAMES);
  });

  it('should give no names for a certificate without a subjectAltName extension', () => {
    const certificate = certificateWith(element(0x30, KEY_USAGE, element(0x04, [3, 2, 7, 0x80])));

    expect(readSubjectAlternativeNames(certificate)).toEqual(NO_NAMES);
  });

  // RFC 5280 §4.2: a certificate must not have the same extension twice; which one to read is not defined.
  it('should give no names for a certificate with two subjectAltName extensions', () => {
    const certificate = certificateWith(
      subjectAltName(element(0x82, ascii('client.example.com'))),
      subjectAltName(element(0x82, ascii('other.example.com'))),
    );

    expect(readSubjectAlternativeNames(certificate)).toEqual(NO_NAMES);
  });

  it.each<[string, Uint8Array]>([
    ['no bytes', new Uint8Array()],
    ['a single byte', Uint8Array.of(0x30)],
    ['an element that is not a SEQUENCE', Uint8Array.from(element(0x04, ascii('client.example.com')))],
    ['a certificate cut short', derOf(OTHER_CERTIFICATE).subarray(0, 300)],
    ['a certificate followed by another byte', Uint8Array.of(...derOf(OTHER_CERTIFICATE), 0)],
    ['a TBSCertificate that is not a SEQUENCE', Uint8Array.from(element(0x30, element(0x04, [1])))],
    ['an indefinite length', Uint8Array.of(0x30, 0x80, 0x30, 0x00, 0x00, 0x00)],
    ['a length of five bytes', Uint8Array.of(0x30, 0x85, 0, 0, 0, 0, 2, 0x30, 0x00)],
    ['a length longer than the bytes', Uint8Array.of(0x30, 0x82, 0x10, 0x00, 0x30, 0x00)],
    ['a tag of several bytes', Uint8Array.of(0x3f, 0x21, 0x00)],
    ['extensions that are not a SEQUENCE', certificateOf(tbsCertificate(element(0xa3, element(0x04, [1]))))],
    ['a subjectAltName whose value is not an OCTET STRING', certificateWith(element(0x30, SUBJECT_ALT_NAME, element(0x30, element(0x82, ascii('client.example.com')))))],
    ['a subjectAltName whose names are not a SEQUENCE', certificateWith(element(0x30, SUBJECT_ALT_NAME, element(0x04, element(0x82, ascii('client.example.com')))))],
    ['a subjectAltName with bytes after its names', certificateWith(element(0x30, SUBJECT_ALT_NAME, element(0x04, element(0x30, element(0x82, ascii('a.example'))), [0])))],
    ['a name whose length runs past the extension', certificateWith(element(0x30, SUBJECT_ALT_NAME, element(0x04, element(0x30, [0x82, 0x20, ...ascii('a.example')]))))],
  ])('should give no names for %s', (_name, bytes) => {
    expect(readSubjectAlternativeNames(bytes)).toEqual(NO_NAMES);
  });
});

describe('sameBytes', () => {
  it('should return true for the same bytes', () => {
    expect(sameBytes(Uint8Array.of(1, 2, 3), [1, 2, 3])).toBe(true);
  });

  it.each([
    ['of another length', [1, 2]],
    ['with another byte', [1, 2, 4]],
  ])('should return false for bytes %s', (_name, other) => {
    expect(sameBytes(Uint8Array.of(1, 2, 3), other)).toBe(false);
  });
});
