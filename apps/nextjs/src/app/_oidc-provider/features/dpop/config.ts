import type { ProviderConfig } from '../../config';
import { isSupportedDpopSigningAlg, SUPPORTED_DPOP_SIGNING_ALGS, type DpopSigningAlg } from './jwk';

declare module '../../config' {
  interface ProviderConfig {
    dpopSigningAlgValuesSupported: readonly string[];
    dpopProofMaxAgeSeconds: number;
    dpopProofLeewaySeconds: number;
    dpopNonceLifetimeSeconds: number;
    dpopNonceRequiredAtAuthorizationServer: boolean;
    dpopNonceRequiredAtResourceServer: boolean;
  }

  interface RegisteredClient {
    dpopBoundAccessTokens?: boolean;
  }
}

declare module '../../app' {
  interface OidcProviderOptions {
    dpopNonceSecret?: string;
  }
}

export const dpopConfigDefaults = {
  dpopSigningAlgValuesSupported: [...SUPPORTED_DPOP_SIGNING_ALGS],
  dpopProofMaxAgeSeconds: 60,
  dpopProofLeewaySeconds: 60,
  dpopNonceLifetimeSeconds: 120,
  dpopNonceRequiredAtAuthorizationServer: false,
  dpopNonceRequiredAtResourceServer: false,
} satisfies Partial<ProviderConfig>;

export function dpopSigningAlgsOf(config: Pick<ProviderConfig, 'dpopSigningAlgValuesSupported'>): readonly DpopSigningAlg[] {
  return [...new Set(config.dpopSigningAlgValuesSupported)].filter(isSupportedDpopSigningAlg);
}
