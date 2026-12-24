import { type AuthorizationOutcome, type AuthorizationRequestInput, isAuthorizationRequestParams } from '../outcome.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'parse-request',
  endpoint: 'authorize',
  kind: 'parse',
  label: '認可リクエストを解析する',
  spec: 'OIDC Core 1.0 §3.1.2.1 / §13.2',
  function: 'parseAuthorizationRequest',
  consumes: ['request'],
  produces: ['params'],
  removable: false,
});

function collectUniqueParams(
  searchParams: URLSearchParams,
): { params: Record<string, string>; duplicateKey?: string } {
  const params: Record<string, string> = {};
  const seen = new Set<string>();
  for (const [key, value] of searchParams) {
    if (seen.has(key)) {
      return { params, duplicateKey: key };
    }
    seen.add(key);
    params[key] = value;
  }
  return { params };
}

export interface RawAuthorizationRequest {
  method: string;
  contentType: string | null;
  query: string;
  body: string | null;
}

function parseAuthorizationRequestParams(
  input: RawAuthorizationRequest,
): { params: Record<string, string>; duplicateKey?: string } | null {
  if (input.method === 'POST') {
    const contentType = input.contentType ?? '';
    // [^authorize.parse-request.1]
    if (!contentType.toLowerCase().split(';')[0].trim().startsWith('application/x-www-form-urlencoded')) {
      return null;
    }
    if (input.body === null) {
      throw new Error('The body of the authorization request could not be read');
    }
    // [^authorize.parse-request.2]
    return collectUniqueParams(new URLSearchParams(input.body));
  }
  return collectUniqueParams(new URLSearchParams(input.query));
}

export function parseAuthorizationRequest(
  input: RawAuthorizationRequest,
): { params: AuthorizationRequestInput } | AuthorizationOutcome {
  const parsed = parseAuthorizationRequestParams(input);

  if (parsed === null) {
    return { kind: 'bad_request', error: 'invalid_request', errorDescription: 'Authorization POST requests must use application/x-www-form-urlencoded' };
  }

  // [^authorize.parse-request.3]
  if (parsed.duplicateKey !== undefined) {
    return { kind: 'bad_request', error: 'invalid_request', errorDescription: `Parameter "${parsed.duplicateKey}" must not be repeated` };
  }

  const rawParams = parsed.params;

  if (!isAuthorizationRequestParams(rawParams)) {
    return { kind: 'bad_request', error: 'invalid_request', errorDescription: 'Missing required parameter: client_id' };
  }

  return { params: rawParams };
}
