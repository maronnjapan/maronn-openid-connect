/**
 * EXPERIMENTAL — OAuth 2.0 Token Exchange settings (RFC 8693), kept apart
 * from the step (steps/dispatch-token-exchange.ts) so the app can set them
 * before the first request.
 *
 * - allowedTargets: the audience / resource values a client may ask an
 *   exchanged token to be issued for. Empty by default (fail safe): with an
 *   empty list every exchange that names a target is rejected with
 *   invalid_target, and only scope-narrowing / lifetime-shortening exchanges
 *   succeed. Add the identifiers of your downstream services here.
 */
const tokenExchangeConfigDefaults = {
  allowedTargets: [] as string[],
};

// Kept on globalThis so every module that reads the settings gets the same
// object, also where a framework loads a module more than once (dev-mode hot
// reloads, separate module layers): what the app sets where it starts reaches
// every request.
const configRegistry = globalThis as typeof globalThis & { __oidcTokenExchangeConfig?: typeof tokenExchangeConfigDefaults };

export const tokenExchangeConfig = (configRegistry.__oidcTokenExchangeConfig ??= tokenExchangeConfigDefaults);
