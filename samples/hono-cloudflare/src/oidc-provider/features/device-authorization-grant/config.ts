import { shared } from '../../shared.js';

export const deviceAuthorizationConfig = shared('deviceAuthorizationConfig', () => ({
  deviceCodeExpiresIn: 600,
  pollInterval: 5,
  maxLoginAttempts: 5,
}));
