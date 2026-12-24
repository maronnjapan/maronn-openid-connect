import { shared } from '../../shared.js';

export const backchannelLogoutConfig = shared('backchannelLogoutConfig', () => ({
  logoutTokenExpiresIn: 120,
  requestTimeoutMs: 5000,
}));

declare module '../../config.js' {
  interface RegisteredClient {
    backchannelLogoutUri?: string;
    backchannelLogoutSessionRequired?: boolean;
  }
}
