import { shared } from '../../shared';

export const tokenExchangeConfig = shared('tokenExchangeConfig', () => ({
  allowedTargets: [] as string[],
}));
