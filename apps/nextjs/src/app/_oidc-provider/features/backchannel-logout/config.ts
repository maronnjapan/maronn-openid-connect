import { shared } from '../../shared';

export const backchannelLogoutConfig = shared('backchannelLogoutConfig', () => ({
  logoutTokenExpiresIn: 120,
  requestTimeoutMs: 5000,
}));

declare module '../../config' {
  interface RegisteredClient {
    backchannelLogoutUri?: string;
    backchannelLogoutSessionRequired?: boolean;
  }
}
