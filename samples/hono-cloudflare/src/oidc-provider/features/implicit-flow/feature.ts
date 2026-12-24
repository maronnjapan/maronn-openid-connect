import { defineFeature } from '../feature.js';
import { FRAGMENT_RESPONSE_MODE_NAME, fragmentResponseModeHandler } from './response-mode.js';
import { implicitResponseTypeHandler } from './response-type.js';

export const implicitFlow = defineFeature({
  id: 'implicit-flow',
  authorize: {
    responseTypes: [implicitResponseTypeHandler],
    responseModes: [fragmentResponseModeHandler],
  },
  discovery: () => ({
    response_modes_supported: [FRAGMENT_RESPONSE_MODE_NAME],
    grant_types_supported: ['implicit'],
  }),
});
