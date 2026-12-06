/**
 * The dependencies the ciba feature adds to the provider's steps (its context
 * hook in feature.ts puts them in).
 */
import type {
  CibaAuthenticationRequestStore,
  CibaLoginTransactionStore,
} from '@maronn-openid-connect/experimental/ciba';

/**
 * EXPERIMENTAL (CIBA Core 1.0 §7.1): resolves a login_hint to the subject the
 * authentication request is for, or null when no user matches.
 */
export type CibaUserResolver = (
  loginHint: string,
) => Promise<{ subject: string } | null> | { subject: string } | null;

declare module '../../dependencies.js' {
  interface ProviderDependencies {
    /** EXPERIMENTAL (CIBA Core 1.0): the authentication requests, by auth_req_id. */
    cibaAuthenticationRequestStore: CibaAuthenticationRequestStore;
    /** EXPERIMENTAL (CIBA Core 1.0): the logins of the approval screen, by transaction. */
    cibaLoginTransactionStore: CibaLoginTransactionStore;
    /** EXPERIMENTAL (CIBA Core 1.0 §7.1): the subject of a login_hint. */
    cibaUserResolver: CibaUserResolver;
  }
}
