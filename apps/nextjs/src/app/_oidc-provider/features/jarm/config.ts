import { assertJarmLifetimeSeconds } from './response-jwt';
import { shared } from '../../shared';

export const jarmConfig = shared('jarmConfig', () => ({
  jarmResponseLifetimeSeconds: 60,
  signingAlg: 'RS256' as 'RS256' | 'ES256',
}));

assertJarmLifetimeSeconds(jarmConfig.jarmResponseLifetimeSeconds);
