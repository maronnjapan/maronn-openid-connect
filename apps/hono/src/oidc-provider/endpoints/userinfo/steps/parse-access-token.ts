import { UserInfoEndpointError } from '../response.js';
import { step } from '../../step.js';

export const meta = step({
  id: 'parse-access-token',
  endpoint: 'userinfo',
  kind: 'parse',
  label: 'Bearer トークンを読み取る',
  spec: 'RFC 6750 §2.1 / §2.2',
  function: 'parseUserInfoRequest',
  consumes: ['userInfoRequest', 'dpopAccessToken'],
  optional: ['dpopAccessToken'],
  produces: ['accessToken'],
  removable: false,
});

export interface UserInfoRequestInput {
  method: string;
  authorization: string | null;
  contentType: string | null;
  body: string | null;
}

export function parseUserInfoRequest(input: UserInfoRequestInput): string {
  const headerToken = readBearerToken(input.authorization ?? '');
  let bodyToken = '';
  if (input.method === 'POST') {
    const contentType = input.contentType ?? '';
    const mediaType = contentType.toLowerCase().split(';')[0]?.trim() ?? '';
    if (mediaType === 'application/x-www-form-urlencoded') {
      // [^userinfo.parse-access-token.1]
      if (input.body === null) {
        throw new UserInfoEndpointError({ status: 400, body: { error: 'invalid_request' } });
      }
      // [^userinfo.parse-access-token.2]
      const body = Object.fromEntries(new URLSearchParams(input.body));
      const candidate = body['access_token'];
      if (typeof candidate === 'string') {
        bodyToken = candidate;
      }
    }
  }

  const methodCount = (headerToken ? 1 : 0) + (bodyToken ? 1 : 0);
  if (methodCount > 1) {
    // [^userinfo.parse-access-token.3]
    throw new UserInfoEndpointError(
      {
        status: 400,
        body: { error: 'invalid_request', error_description: 'Multiple access token methods are not allowed' },
      },
      { error: 'invalid_request' },
    );
  }
  const accessToken = headerToken || bodyToken;
  if (!accessToken) {
    // [^userinfo.parse-access-token.4]
    throw new UserInfoEndpointError(
      { status: 401, body: { error: 'invalid_token', error_description: 'Access token is required' } },
      'without-error',
    );
  }
  return accessToken;
}

function readBearerToken(authorizationHeader: string): string {
  return /^Bearer +(.*)$/i.exec(authorizationHeader)?.[1] ?? '';
}
