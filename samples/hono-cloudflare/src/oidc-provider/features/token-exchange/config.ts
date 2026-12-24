import { shared } from '../../shared.js';

export const tokenExchangeConfig = shared('tokenExchangeConfig', () => ({
  allowedTargets: [] as string[],
}));
