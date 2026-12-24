import type { TokenClientInfo } from '../../core/index.js';
import type { RegisteredClient } from '../../config.js';
import type { ClientCertificate } from './certificate.js';
import { readSubjectAlternativeNames, sameBytes, type SubjectAlternativeNames } from './x509.js';

export type CertificateSubjectKind = 'dns' | 'uri' | 'ip' | 'email';

export interface CertificateSubject {
  readonly kind: CertificateSubjectKind;
  readonly value: string;
}

export const CERTIFICATE_SUBJECT_METADATA = [
  { kind: 'dns', member: 'tlsClientAuthSanDns', metadata: 'tls_client_auth_san_dns' },
  { kind: 'uri', member: 'tlsClientAuthSanUri', metadata: 'tls_client_auth_san_uri' },
  { kind: 'ip', member: 'tlsClientAuthSanIp', metadata: 'tls_client_auth_san_ip' },
  { kind: 'email', member: 'tlsClientAuthSanEmail', metadata: 'tls_client_auth_san_email' },
] as const satisfies readonly { kind: CertificateSubjectKind; member: keyof RegisteredClient; metadata: string }[];

export function presentsRegisteredSubject(client: TokenClientInfo, certificate: ClientCertificate): boolean {
  if (certificate.chainVerified !== true) return false;
  const subject = registeredCertificateSubjectOf(client);
  if (subject === undefined || certificate.der === undefined) return false;
  return matchesRegisteredSubject(subject, readSubjectAlternativeNames(certificate.der));
}

export function registeredCertificateSubjectOf(client: TokenClientInfo): CertificateSubject | undefined {
  const registered = client as RegisteredClient & { registrationMetadata?: Readonly<Record<string, unknown>> };
  const subjects: { kind: CertificateSubjectKind; value: unknown }[] = [];
  for (const { kind, member, metadata } of CERTIFICATE_SUBJECT_METADATA) {
    const value: unknown = registered[member] ?? registered.registrationMetadata?.[metadata];
    if (value !== undefined && value !== null) subjects.push({ kind, value });
  }
  const [subject, ...others] = subjects;
  if (subject === undefined || others.length > 0) return undefined;
  return typeof subject.value === 'string' && subject.value !== '' ? { kind: subject.kind, value: subject.value } : undefined;
}

export function matchesRegisteredSubject(subject: CertificateSubject, names: SubjectAlternativeNames): boolean {
  if (subject.kind === 'ip') {
    const address = parseIpAddress(subject.value);
    return address !== undefined && names.ip.some((entry) => sameBytes(entry, address));
  }
  return names[subject.kind].includes(subject.value);
}

export function parseIpAddress(text: string): Uint8Array | undefined {
  return text.includes(':') ? parseIpv6Address(text) : parseIpv4Address(text);
}

function parseIpv4Address(text: string): Uint8Array | undefined {
  const parts = text.split('.');
  if (parts.length !== 4) return undefined;
  const bytes = new Uint8Array(4);
  for (const [index, part] of parts.entries()) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) return undefined;
    bytes[index] = Number(part);
  }
  return bytes;
}

function parseIpv6Address(text: string): Uint8Array | undefined {
  const halves = text.split('::');
  if (halves.length > 2) return undefined;
  const compressed = halves.length === 2;
  const head = ipv6GroupsOf(halves[0] ?? '', !compressed);
  const tail = compressed ? ipv6GroupsOf(halves[1] ?? '', true) : [];
  if (head === undefined || tail === undefined) return undefined;
  const count = head.length + tail.length;
  if (compressed ? count > 7 : count !== 8) return undefined;
  const groups = [...head, ...new Array<number>(8 - count).fill(0), ...tail];
  const bytes = new Uint8Array(16);
  for (const [index, group] of groups.entries()) {
    bytes[index * 2] = group >> 8;
    bytes[index * 2 + 1] = group & 0xff;
  }
  return bytes;
}

function ipv6GroupsOf(half: string, last: boolean): number[] | undefined {
  if (half === '') return [];
  const parts = half.split(':');
  const groups: number[] = [];
  for (const [index, part] of parts.entries()) {
    if (last && index === parts.length - 1 && part.includes('.')) {
      const ipv4 = parseIpv4Address(part);
      if (ipv4 === undefined) return undefined;
      groups.push(((ipv4[0] as number) << 8) | (ipv4[1] as number), ((ipv4[2] as number) << 8) | (ipv4[3] as number));
      continue;
    }
    if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return undefined;
    groups.push(Number.parseInt(part, 16));
  }
  return groups;
}
