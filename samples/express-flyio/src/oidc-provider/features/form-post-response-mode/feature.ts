import { defineFeature } from '../feature.js';
import { FORM_POST_RESPONSE_MODE_NAME, formPostResponseModeHandler } from './response-mode.js';

export const formPostResponseMode = defineFeature({
  id: 'form-post-response-mode',
  authorize: { responseModes: [formPostResponseModeHandler] },
  discovery: () => ({ response_modes_supported: [FORM_POST_RESPONSE_MODE_NAME] }),
});
