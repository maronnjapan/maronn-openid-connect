import { jarmConfig } from './config.js';
import { JARM_SUPPORTED_RESPONSE_MODES } from './request-mode.js';
import { defineFeature } from '../feature.js';
import { jarmResponseModeHandler } from './response-mode.js';

export const jarm = defineFeature({
  id: 'jarm',
  authorize: { responseModes: [jarmResponseModeHandler] },
  discovery: () => ({
    response_modes_supported: [...JARM_SUPPORTED_RESPONSE_MODES],
    authorization_signing_alg_values_supported: [jarmConfig.signingAlg],
  }),
});
