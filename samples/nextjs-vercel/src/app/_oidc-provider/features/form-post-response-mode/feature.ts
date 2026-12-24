import { defineFeature } from '../feature';
import { FORM_POST_RESPONSE_MODE_NAME, formPostResponseModeHandler } from './response-mode';

export const formPostResponseMode = defineFeature({
  id: 'form-post-response-mode',
  authorize: { responseModes: [formPostResponseModeHandler] },
  discovery: () => ({ response_modes_supported: [FORM_POST_RESPONSE_MODE_NAME] }),
});
