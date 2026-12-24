export interface SubjectAlternativeNames {
  readonly dns: readonly string[];
  readonly uri: readonly string[];
  readonly ip: readonly Uint8Array[];
  readonly email: readonly string[];
}

interface DerElement {
  readonly tag: number;
  readonly start: number;
  readonly end: number;
}

const SEQUENCE = 0x30;
const OBJECT_IDENTIFIER = 0x06;
const OCTET_STRING = 0x04;
const EXTENSIONS = 0xa3;
const SUBJECT_ALT_NAME = [0x55, 0x1d, 0x11] as const;
const RFC822_NAME = 0x81;
const DNS_NAME = 0x82;
const UNIFORM_RESOURCE_IDENTIFIER = 0x86;
const IP_ADDRESS = 0x87;

export function readSubjectAlternativeNames(der: Uint8Array): SubjectAlternativeNames {
  const dns: string[] = [];
  const uri: string[] = [];
  const ip: Uint8Array[] = [];
  const email: string[] = [];
  const names = subjectAltNameOf(der);
  for (const name of names ?? []) {
    const content = der.subarray(name.start, name.end);
    if (name.tag === IP_ADDRESS) {
      if (content.length === 4 || content.length === 16) ip.push(content.slice());
      continue;
    }
    const target = name.tag === DNS_NAME ? dns : name.tag === UNIFORM_RESOURCE_IDENTIFIER ? uri : name.tag === RFC822_NAME ? email : undefined;
    if (target === undefined) continue;
    const text = asciiOf(content);
    if (text !== undefined) target.push(text);
  }
  return { dns, uri, ip, email };
}

function subjectAltNameOf(der: Uint8Array): readonly DerElement[] | undefined {
  const certificate = readDerElement(der, 0, der.length);
  if (certificate === undefined || certificate.tag !== SEQUENCE || certificate.end !== der.length) return undefined;
  const tbsCertificate = readDerElement(der, certificate.start, certificate.end);
  if (tbsCertificate === undefined || tbsCertificate.tag !== SEQUENCE) return undefined;
  const wrapper = childrenOf(der, tbsCertificate)?.find((element) => element.tag === EXTENSIONS);
  if (wrapper === undefined) return undefined;
  const extensions = readDerElement(der, wrapper.start, wrapper.end);
  if (extensions === undefined || extensions.tag !== SEQUENCE || extensions.end !== wrapper.end) return undefined;

  const values: DerElement[] = [];
  for (const extension of childrenOf(der, extensions) ?? []) {
    const members = extension.tag === SEQUENCE ? childrenOf(der, extension) : undefined;
    const identifier = members?.[0];
    const value = members?.[members.length - 1];
    if (identifier === undefined || value === undefined || identifier.tag !== OBJECT_IDENTIFIER) continue;
    if (!sameBytes(der.subarray(identifier.start, identifier.end), SUBJECT_ALT_NAME)) continue;
    if (value.tag !== OCTET_STRING) return undefined;
    values.push(value);
  }
  const [value, ...others] = values;
  if (value === undefined || others.length > 0) return undefined;

  const generalNames = readDerElement(der, value.start, value.end);
  if (generalNames === undefined || generalNames.tag !== SEQUENCE || generalNames.end !== value.end) return undefined;
  return childrenOf(der, generalNames);
}

function readDerElement(bytes: Uint8Array, offset: number, limit: number): DerElement | undefined {
  if (offset + 2 > limit) return undefined;
  const tag = bytes[offset] as number;
  if ((tag & 0x1f) === 0x1f) return undefined;
  const first = bytes[offset + 1] as number;
  let start = offset + 2;
  let length = first;
  if (first >= 0x80) {
    const count = first & 0x7f;
    if (count === 0 || count > 4 || start + count > limit) return undefined;
    length = 0;
    for (let index = 0; index < count; index += 1) length = length * 256 + (bytes[start + index] as number);
    start += count;
  }
  const end = start + length;
  if (end > limit) return undefined;
  return { tag, start, end };
}

function childrenOf(bytes: Uint8Array, parent: DerElement): DerElement[] | undefined {
  const children: DerElement[] = [];
  let offset = parent.start;
  while (offset < parent.end) {
    const child = readDerElement(bytes, offset, parent.end);
    if (child === undefined) return undefined;
    children.push(child);
    offset = child.end;
  }
  return children;
}

function asciiOf(bytes: Uint8Array): string | undefined {
  let text = '';
  for (const byte of bytes) {
    if (byte > 0x7f) return undefined;
    text += String.fromCharCode(byte);
  }
  return text;
}

export function sameBytes(left: ArrayLike<number>, right: ArrayLike<number>): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}
