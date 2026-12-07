/**
 * EXPERIMENTAL — Device Authorization Grant settings (RFC 8628).
 *
 * Read by the device authorization endpoint and the verification UI (/device).
 *
 * - deviceCodeExpiresIn: §3.2 expires_in, in seconds. Keep it short: it is the
 *   window in which a user_code can be guessed (§5.1) or phished (§5.4).
 * - pollInterval: §3.2 interval, in seconds. The token endpoint raises a
 *   record's own interval by 5 every time it answers slow_down.
 * - maxLoginAttempts: failed device logins allowed per record before it is
 *   denied. Per-record only — see submitDeviceLogin() in
 *   endpoints/device/steps/submit-login.ts.
 *
 * Not configurable: the user_code charset (RFC 8628 §6.1 base-20) and length
 * (8). They carry the entropy claim, so they are constants in the experimental
 * package rather than something a config typo can weaken.
 */
const deviceAuthorizationConfigDefaults = {
  deviceCodeExpiresIn: 600,
  pollInterval: 5,
  maxLoginAttempts: 5,
};

// Kept on globalThis so every module that reads the settings gets the same
// object, also where a framework loads a module more than once (dev-mode hot
// reloads, separate module layers): what the app sets where it starts reaches
// every request.
const configRegistry = globalThis as typeof globalThis & {
  __oidcDeviceAuthorizationConfig?: typeof deviceAuthorizationConfigDefaults;
};

export const deviceAuthorizationConfig = (configRegistry.__oidcDeviceAuthorizationConfig ??=
  deviceAuthorizationConfigDefaults);
