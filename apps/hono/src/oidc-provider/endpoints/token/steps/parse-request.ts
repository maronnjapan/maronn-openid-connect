import type { TokenRequestParams } from '../../../core/index.js';
import { type TokenRequestBody, TokenEndpointError } from '../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'token',
  kind: 'parse',
  label: 'トークンリクエストを解析する',
  spec: 'RFC 6749 §4.1.3 / §3.2',
  function: 'parseTokenRequest',
  consumes: ['request'],
  produces: ['params', 'authorization'],
  removable: false,
});

function isTokenRequestParams(
  params: unknown,
): params is TokenRequestParams {
  if (typeof params !== 'object' || params === null) return false;
  const p = params as Record<string, unknown>;
  return typeof p['grant_type'] === 'string';
}

function isFormUrlEncoded(contentType: string): boolean {
  const [mediaType = ''] = contentType.toLowerCase().split(';');
  return mediaType.trim() === 'application/x-www-form-urlencoded';
}

export interface TokenRequestInput {
  contentType: string | null;
  authorization: string | null;
  body: string | null;
}

export function parseTokenRequest(input: TokenRequestInput): { params: TokenRequestBody; authorization: string } {
  // [^token.parse-request.1]
  const contentType = input.contentType ?? '';
  if (!isFormUrlEncoded(contentType)) {
    throw new TokenEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Token requests must use application/x-www-form-urlencoded' },
    });
  }
  if (input.body === null) throw new Error('The body of the token request could not be read');

  // [^token.parse-request.2]
  const rawBody = input.body;
  const searchParams = new URLSearchParams(rawBody);
  const rawParams: Record<string, string> = {};
  const seen = new Set<string>();
  let duplicateKey: string | undefined;
  for (const [key, value] of searchParams) {
    if (seen.has(key)) {
      duplicateKey = key;
      break;
    }
    seen.add(key);
    rawParams[key] = value;
  }
  const authorization = input.authorization ?? '';

  if (duplicateKey !== undefined) {
    throw new TokenEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: `Parameter "${duplicateKey}" must not be repeated` },
    });
  }

  if (!isTokenRequestParams(rawParams)) {
    throw new TokenEndpointError({
      status: 400,
      body: { error: 'invalid_request', error_description: 'Missing required parameter: grant_type' },
    });
  }

  return { params: rawParams, authorization };
}
