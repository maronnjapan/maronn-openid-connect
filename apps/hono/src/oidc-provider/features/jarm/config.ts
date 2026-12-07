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
 * Not configurable: the signing algorithm (RS256, JARM Section 3's default for a
 * client with no registered authorization_signed_response_alg), the response
 * parameter name (`response`, JARM Section 2.3.1) and the supported response
 * modes (`query.jwt` / `jwt` for response_type=code only, so `fragment.jwt` and
 * `form_post.jwt` are rejected with invalid_request; a response type that
 * returns tokens, such as the Implicit Flow's, is never JWT-secured here).
 */
import { assertJarmLifetimeSeconds } from '@maronn-openid-connect/experimental/jarm';

const jarmConfigDefaults = {
  jarmResponseLifetimeSeconds: 60,
};

// Kept on globalThis so every module that reads the settings gets the same
// object, also where a framework loads a module more than once (dev-mode hot
// reloads, separate module layers): what the app sets where it starts reaches
// every request.
const configRegistry = globalThis as typeof globalThis & { __oidcJarmConfig?: typeof jarmConfigDefaults };

export const jarmConfig = (configRegistry.__oidcJarmConfig ??= jarmConfigDefaults);

assertJarmLifetimeSeconds(jarmConfig.jarmResponseLifetimeSeconds);
