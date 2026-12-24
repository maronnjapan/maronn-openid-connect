import { jarmConfig } from './config';
import { JARM_SUPPORTED_RESPONSE_MODES } from './request-mode';
import { defineFeature } from '../feature';
import { jarmResponseModeHandler } from './response-mode';

export const jarm = defineFeature({
  id: 'jarm',
  authorize: { responseModes: [jarmResponseModeHandler] },
  discovery: () => ({
    response_modes_supported: [...JARM_SUPPORTED_RESPONSE_MODES],
    authorization_signing_alg_values_supported: [jarmConfig.signingAlg],
  }),
});
