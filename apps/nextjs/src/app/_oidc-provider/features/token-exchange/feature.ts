import { TOKEN_EXCHANGE_GRANT_TYPE } from '@maronn-openid-connect/experimental/token-exchange';
import { defineFeature } from '../feature';

export const tokenExchange = defineFeature({
  id: 'token-exchange',
  token: { grants: [TOKEN_EXCHANGE_GRANT_TYPE] },
});
