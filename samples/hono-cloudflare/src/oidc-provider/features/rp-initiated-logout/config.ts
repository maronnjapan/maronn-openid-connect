/**
 * EXPERIMENTAL — settings for RP-Initiated Logout.
 *
 * postLogoutRedirectUris is the registry §3 checks against: client_id → the
 * exact post_logout_redirect_uri values that client registered (a registry of
 * its own — the authorize redirect_uris are NOT reused). A requested URI is
 * used only on an exact string match for the client the id_token_hint
 * verified for; everything else falls back to the completed page
 * (fail-closed). The default is empty, so no logout redirect happens until
 * you register one here.
 */
const rpInitiatedLogoutConfigDefaults = {
  postLogoutRedirectUris: {} as Record<string, string[]>,
};

// Kept on globalThis so every module that reads the settings gets the same
// object, also where a framework loads a module more than once (dev-mode hot
// reloads, separate module layers): what the app sets where it starts reaches
// every request.
const configRegistry = globalThis as typeof globalThis & {
  __oidcRpInitiatedLogoutConfig?: typeof rpInitiatedLogoutConfigDefaults;
};

export const rpInitiatedLogoutConfig = (configRegistry.__oidcRpInitiatedLogoutConfig ??=
  rpInitiatedLogoutConfigDefaults);
