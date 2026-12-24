import { DEFAULT_REQUEST_URI_OPTIONS, SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS } from '../../core/index.js';
import { defineFeature } from '../feature.js';
import './config.js';

export const requestObject = defineFeature({
  id: 'request-object',
  config: {
    allowUnsignedRequestObject: false,
    requestObjectSigningAlgValuesSupported: [...SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS],
    requestUriParameterSupported: true,
    requireRequestUriRegistration: false,
    allowInsecureRequestUri: false,
    requestUriTimeoutMs: DEFAULT_REQUEST_URI_OPTIONS.timeoutMs,
    requestUriMaxBytes: DEFAULT_REQUEST_URI_OPTIONS.maxBytes,
    requestUriMaxLength: DEFAULT_REQUEST_URI_OPTIONS.maxLength,
  },
  discovery: (_issuer, config) => ({
    request_parameter_supported: true,
    request_object_signing_alg_values_supported: [
      ...config.requestObjectSigningAlgValuesSupported,
      ...(config.allowUnsignedRequestObject ? ['none'] : []),
    ],
    request_uri_parameter_supported: config.requestUriParameterSupported,
    require_request_uri_registration: config.requireRequestUriRegistration,
  }),
});
