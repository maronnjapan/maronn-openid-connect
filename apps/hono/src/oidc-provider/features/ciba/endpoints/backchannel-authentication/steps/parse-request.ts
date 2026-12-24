import { sanitizeErrorDescription } from '../../../../../core/index.js';
import { BackchannelAuthenticationEndpointError } from '../response.js';
import { step } from '../../../../../endpoints/step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'backchannel-authentication',
  feature: 'ciba',
  kind: 'parse',
  label: 'バックチャネル認証リクエストを解析する',
  spec: 'CIBA Core 1.0 §7.1',
  function: 'parseBackchannelAuthenticationRequest',
  consumes: ['request'],
  produces: ['params', 'authorization'],
  removable: false,
});

function isFormUrlEncoded(contentType: string): boolean {
  const [mediaType = ''] = contentType.toLowerCase().split(';');
  return mediaType.trim() === 'application/x-www-form-urlencoded';
}

export interface BackchannelAuthenticationRequestInput {
  contentType: string | null;
  authorization: string | null;
  body: string | null;
}

export function parseBackchannelAuthenticationRequest(input: BackchannelAuthenticationRequestInput): { params: Record<string, string>; authorization: string } {
  const contentType = input.contentType ?? '';
  if (!isFormUrlEncoded(contentType)) {
    throw new BackchannelAuthenticationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Backchannel authentication requests must use application/x-www-form-urlencoded' },
    });
  }

  if (input.body === null) throw new Error('The body of the backchannel authentication request could not be read');
  // [^ciba.backchannel-authentication.parse-request.1]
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
    throw new BackchannelAuthenticationEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: `Parameter "${sanitizeErrorDescription(duplicateKey)}" must not be repeated` },
    });
  }

  const authorization = input.authorization ?? '';
  return { params, authorization };
}
