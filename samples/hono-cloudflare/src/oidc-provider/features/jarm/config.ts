/**
 * EXPERIMENTAL — JWT Secured Authorization Response Mode (JARM).
 *
 * This feature was generated because the OP was created with `--enable jarm`.
 * It is backed by @maronn-openid-connect/experimental, whose API is NOT stable: it may
 * change in a breaking way between releases. Do not build production code on it
 * without pinning the version.
 *
 * Read by the response mode of this feature (response-mode.ts), which the
 * authorize and consent endpoints answer in.
 *
 * - jarmResponseLifetimeSeconds: how long the response JWT stays valid (its
 *   `exp` claim). JARM Section 2.1 RECOMMENDs a maximum lifetime of 10 minutes,
 *   so values outside 5-600 seconds fail fast at module load. Keep it short: the
 *   JWT rides in a URL and only needs to survive one browser redirect.
 *
 * signingAlg: select the same algorithm for signing and discovery.
 */
import { assertJarmLifetimeSeconds } from '@maronn-openid-connect/experimental/jarm';
import { shared } from '../../shared.js';

export const jarmConfig = shared('jarmConfig', () => ({
  jarmResponseLifetimeSeconds: 60,
  signingAlg: 'RS256' as 'RS256' | 'ES256',
}));

assertJarmLifetimeSeconds(jarmConfig.jarmResponseLifetimeSeconds);
