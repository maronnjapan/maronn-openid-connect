import { assertJarmLifetimeSeconds } from './response-jwt.js';
import { shared } from '../../shared.js';

export const jarmConfig = shared('jarmConfig', () => ({
  jarmResponseLifetimeSeconds: 60,
  signingAlg: 'RS256' as 'RS256' | 'ES256',
}));

assertJarmLifetimeSeconds(jarmConfig.jarmResponseLifetimeSeconds);
