import type { CibaUserResolver } from './dependencies.js';
import { shared } from '../../shared.js';

export const cibaConfig = shared('cibaConfig', () => ({
  authReqIdExpiresIn: 120,
  pollingInterval: 5,
  maxPendingPerSubject: 10,
  maxLoginAttempts: 5,
}));

if (cibaConfig.authReqIdExpiresIn < 30 || cibaConfig.authReqIdExpiresIn > 600) {
  throw new Error('cibaConfig.authReqIdExpiresIn must be between 30 and 600 seconds');
}
if (cibaConfig.pollingInterval < 1 || cibaConfig.pollingInterval > 60) {
  throw new Error('cibaConfig.pollingInterval must be between 1 and 60 seconds');
}
if (cibaConfig.maxPendingPerSubject < 1 || cibaConfig.maxPendingPerSubject > 100) {
  throw new Error('cibaConfig.maxPendingPerSubject must be between 1 and 100');
}

declare module '../../app.js' {
  interface OidcProviderOptions {
    cibaUserResolver?: CibaUserResolver;
  }
}

declare module '../../config.js' {
  interface RegisteredClient {
    backchannelTokenDeliveryMode?: 'poll' | 'ping' | 'push';
  }
}
