import { sanitizeErrorDescription } from '../../../../../core/index.js';
import { DeviceAuthorizationEndpointError } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'device-authorization',
  feature: 'device-authorization-grant',
  kind: 'parse',
  label: 'デバイス認可リクエストを解析する',
  spec: 'RFC 8628 §3.1',
  function: 'parseDeviceAuthorizationRequest',
  consumes: ['request'],
  produces: ['params', 'authorization'],
  removable: false,
});

function isFormUrlEncoded(contentType: string): boolean {
  const [mediaType = ''] = contentType.toLowerCase().split(';');
  return mediaType.trim() === 'application/x-www-form-urlencoded';
}

export interface DeviceAuthorizationRequestInput {
  contentType: string | null;
  authorization: string | null;
  body: string | null;
}

export function parseDeviceAuthorizationRequest(input: DeviceAuthorizationRequestInput): { params: Record<string, string>; authorization: string } {
  const contentType = input.contentType ?? '';
  if (!isFormUrlEncoded(contentType)) {
    throw new DeviceAuthorizationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Device authorization requests must use application/x-www-form-urlencoded' },
    });
  }

  if (input.body === null) throw new Error('The body of the device authorization request could not be read');
  // [^device-authorization-grant.device-authorization.parse-request.1]
  const rawBody = input.body;
  const params: Record<string, string> = {};
  const seen = new Set<string>();
  let duplicateKey: string | undefined;
  for (const [key, value] of new URLSearchParams(rawBody)) {
    if (seen.has(key)) {
      duplicateKey = key;
      break;
    }
    seen.add(key);
    params[key] = value;
  }

  if (duplicateKey !== undefined) {
    throw new DeviceAuthorizationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: `Parameter "${sanitizeErrorDescription(duplicateKey)}" must not be repeated` },
    });
  }

  const authorization = input.authorization ?? '';
  return { params, authorization };
}
