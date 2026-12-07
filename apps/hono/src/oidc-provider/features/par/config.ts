/**
 * EXPERIMENTAL — Pushed Authorization Requests settings (RFC 9126), read by
 * the par endpoint, the resolve-pushed-request step of the authorization
 * endpoint and discovery (feature.ts).
 *
 * - expiresInSeconds: request_uri lifetime. RFC 9126 §2.2 recommends 5–600
 *   seconds; values outside that range fail fast at module load.
 * - requirePushedAuthorizationRequests: RFC 9126 §5. When true, /authorize
 *   rejects any request that did not go through the par endpoint, and
 *   discovery advertises require_pushed_authorization_requests: true.
 */
import { assertParExpiresInSeconds } from '@maronn-openid-connect/experimental/par';

const parConfigDefaults = {
  expiresInSeconds: 60,
  requirePushedAuthorizationRequests: false,
};

// Kept on globalThis so every module that reads the settings gets the same
// object, also where a framework loads a module more than once (dev-mode hot
// reloads, separate module layers): what the app sets where it starts reaches
// every request.
const configRegistry = globalThis as typeof globalThis & { __oidcParConfig?: typeof parConfigDefaults };

export const parConfig = (configRegistry.__oidcParConfig ??= parConfigDefaults);

assertParExpiresInSeconds(parConfig.expiresInSeconds);
