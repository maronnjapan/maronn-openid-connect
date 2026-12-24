import type { ProviderConfig } from '../../config.js';
import { dpopNonceKeyOf, issueDpopNonce, type DpopNonceScope, type DpopNonceServer } from './nonce.js';
import type { ResponseHeaders } from '../../endpoints/response.js';
import { decodeDpopProof, readDpopProofHeader, validateDpopProofNonce, type DpopProofInput } from './proof.js';
import type { ProviderDependencies } from '../../dependencies.js';

export function authorizationServerNonceOf(
  config: Pick<ProviderConfig, 'dpopNonceRequiredAtAuthorizationServer'>,
): DpopNonceServer | undefined {
  return config.dpopNonceRequiredAtAuthorizationServer ? 'authorization-server' : undefined;
}

export function resourceServerNonceOf(
  config: Pick<ProviderConfig, 'dpopNonceRequiredAtResourceServer'>,
): DpopNonceServer | undefined {
  return config.dpopNonceRequiredAtResourceServer ? 'resource-server' : undefined;
}

export async function provideDpopNonce(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret'>,
  server: DpopNonceServer,
  responseHeaders: ResponseHeaders,
): Promise<void> {
  const config: ProviderConfig = deps.config;
  const key = await dpopNonceKeyOf(deps.dpopNonceSecret);
  responseHeaders['DPoP-Nonce'] = await issueDpopNonce(key, { server, issuer: config.issuer }, Math.floor(Date.now() / 1000));
}

export async function requireDpopNonce(
  deps: Pick<ProviderDependencies, 'config' | 'dpopNonceSecret'>,
  input: Pick<DpopProofInput, 'dpop'>,
  server: DpopNonceServer,
  responseHeaders: ResponseHeaders,
): Promise<number | undefined> {
  const proof = readDpopProofHeader(input.dpop);
  if (proof === undefined) return undefined;
  const config: ProviderConfig = deps.config;
  const key = await dpopNonceKeyOf(deps.dpopNonceSecret);
  const scope: DpopNonceScope = { server, issuer: config.issuer };
  const now = Math.floor(Date.now() / 1000);
  responseHeaders['DPoP-Nonce'] = await issueDpopNonce(key, scope, now);
  const { claims } = decodeDpopProof(proof);
  await validateDpopProofNonce(claims, key, scope, { now, lifetimeSeconds: config.dpopNonceLifetimeSeconds });
  return now;
}
