import { describe, expect, it } from 'vitest';
import { respondUserInfo } from './respond.js';

describe('respondUserInfo', () => {
  // RFC 6750 §5.2 / OIDC Core 1.0 §16.4: UserInfo carries personal data and is never cached.
  it('should keep the status and the JSON body and add the no-store and no-cache headers', () => {
    const response = respondUserInfo({ status: 200, body: { sub: 'alice' } });

    expect(response).toEqual({
      status: 200,
      body: { sub: 'alice' },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });

  // OIDC Core 1.0 §5.3.2: a signed response is the JWT with Content-Type application/jwt.
  it('should keep a text body and the headers of the response beside the no-store pair', () => {
    const response = respondUserInfo({
      status: 200,
      text: 'header.payload.signature',
      headers: { 'Content-Type': 'application/jwt' },
    });

    expect(response).toEqual({
      status: 200,
      text: 'header.payload.signature',
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', 'Content-Type': 'application/jwt' },
    });
  });

  it('should answer an empty JSON object when there is no body', () => {
    const response = respondUserInfo({ status: 500 });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({});
  });
});
