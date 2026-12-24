import {
  isClientJwksUriError,
  selectRegisteredClientAuthMethods,
  type Jwk,
  type JwkSet,
  type MutualTlsClientAuthentication,
} from '../../core/index.js';
import { getClientKeyResolver, type GetClientKeyResolverDependencies } from '../../client-jwks-uri.js';
import type { ProviderDependencies } from '../../dependencies.js';
import { certificateThumbprintOf, readClientCertificate, type MtlsRequestInput } from './certificate.js';
import { presentsRegisteredSubject } from './subject.js';

export const TLS_CLIENT_AUTH_METHOD = 'tls_client_auth';

export const SELF_SIGNED_TLS_CLIENT_AUTH_METHOD = 'self_signed_tls_client_auth';

export const SELF_SIGNED_CERTIFICATE_KEY_PURPOSE = 'self_signed_tls_client_auth';

export type AuthenticateMtlsClientDependencies = Pick<ProviderDependencies, 'tokenClientResolver'> &
  GetClientKeyResolverDependencies;

export async function authenticateMtlsClient(
  deps: AuthenticateMtlsClientDependencies,
  input: MtlsRequestInput,
  clientId: string | undefined,
): Promise<MutualTlsClientAuthentication | undefined> {
  if (clientId === undefined || clientId === '') return undefined;
  const client = await deps.tokenClientResolver.findClient(clientId);
  if (client === null) return undefined;
  const methods = selectRegisteredClientAuthMethods(client);
  const pki = methods.includes(TLS_CLIENT_AUTH_METHOD);
  const selfSigned = methods.includes(SELF_SIGNED_TLS_CLIENT_AUTH_METHOD);
  if (!pki && !selfSigned) return undefined;

  const certificate = await readClientCertificate(input);
  if (certificate === undefined) return undefined;

  // [^mtls.client-auth.1]
  if (pki && presentsRegisteredSubject(client, certificate)) {
    return { clientId, method: TLS_CLIENT_AUTH_METHOD };
  }
  // [^mtls.client-auth.2]
  if (selfSigned && (await presentsRegisteredCertificate(deps, clientId, certificate.x5tS256))) {
    return { clientId, method: SELF_SIGNED_TLS_CLIENT_AUTH_METHOD };
  }
  return undefined;
}

export async function presentsRegisteredCertificate(
  deps: GetClientKeyResolverDependencies,
  clientId: string,
  x5tS256: string,
): Promise<boolean> {
  const resolver = getClientKeyResolver(deps);
  try {
    if (await matchesRegisteredCertificate(await resolver.findClientKeys(clientId, SELF_SIGNED_CERTIFICATE_KEY_PURPOSE), x5tS256)) {
      return true;
    }
    const refreshed = await resolver.findClientKeys(clientId, SELF_SIGNED_CERTIFICATE_KEY_PURPOSE, { kid: x5tS256 });
    return await matchesRegisteredCertificate(refreshed, x5tS256);
  } catch (error) {
    // [^mtls.client-auth.3]
    if (isClientJwksUriError(error)) return false;
    throw error;
  }
}

export async function matchesRegisteredCertificate(jwks: JwkSet, x5tS256: string): Promise<boolean> {
  for (const key of jwks.keys) {
    if ((await registeredCertificateThumbprintOf(key)) === x5tS256) return true;
  }
  return false;
}

export async function registeredCertificateThumbprintOf(key: Jwk): Promise<string | undefined> {
  const certificate = key.x5c?.[0];
  if (certificate === undefined) return undefined;
  let binary: string;
  try {
    binary = atob(certificate);
  } catch {
    return undefined;
  }
  if (binary === '') return undefined;
  return certificateThumbprintOf(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}
