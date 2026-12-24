import { DEFAULT_REQUEST_URI_OPTIONS, SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS } from '../../core';
import { defineFeature } from '../feature';
import './config';

export const requestObject = defineFeature({
  id: 'request-object',
  config: {
    allowUnsignedRequestObject: process.env.OIDC_ALLOW_UNSIGNED_REQUEST_OBJECT === '1',
    requestObjectSigningAlgValuesSupported: [...SUPPORTED_REQUEST_OBJECT_SIGNING_ALGS],
    requestUriParameterSupported: true,
    requireRequestUriRegistration: process.env.OIDC_REQUIRE_REQUEST_URI_REGISTRATION === '1',
    allowInsecureRequestUri: process.env.OIDC_ALLOW_INSECURE_REQUEST_URI === '1',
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
