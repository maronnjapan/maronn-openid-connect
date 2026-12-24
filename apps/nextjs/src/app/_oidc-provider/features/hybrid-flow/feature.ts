import { defineFeature } from '../feature';
import { hybridResponseTypeHandler } from './response-type';

export const hybridFlow = defineFeature({
  id: 'hybrid-flow',
  authorize: {
    responseTypes: [hybridResponseTypeHandler],
  },
  discovery: () => ({
    grant_types_supported: ['implicit'],
    claims_supported: ['c_hash'],
  }),
});
