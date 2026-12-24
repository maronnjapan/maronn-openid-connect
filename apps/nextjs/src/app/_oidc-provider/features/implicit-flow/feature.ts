import { defineFeature } from '../feature';
import { FRAGMENT_RESPONSE_MODE_NAME, fragmentResponseModeHandler } from './response-mode';
import { implicitResponseTypeHandler } from './response-type';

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
