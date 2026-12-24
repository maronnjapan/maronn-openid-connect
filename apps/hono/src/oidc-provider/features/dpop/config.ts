import type { ProviderConfig } from '../../config.js';
import { isSupportedDpopSigningAlg, SUPPORTED_DPOP_SIGNING_ALGS, type DpopSigningAlg } from './jwk.js';

declare module '../../config.js' {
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

declare module '../../app.js' {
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
