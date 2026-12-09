import { describe, expect, it } from 'vitest';
import { respondUserInfo } from './respond.js';

describe('respondUserInfo', () => {
  // RFC 6750 §5.2 / OIDC Core 1.0 §16.4: UserInfo carries personal data and is never cached.
  it('should describe the JSON body with no-store and no-cache', () => {
    const response = respondUserInfo({ status: 200, body: { sub: 'alice' } });

    expect(response.status).toBe(200);
    expect(response.headers).toEqual({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    expect(response.body).toEqual({ sub: 'alice' });
    expect(response.text).toBeUndefined();
  });

  it('should describe a text body with the headers of the response', () => {
    const response = respondUserInfo({
      status: 200,
      text: 'header.payload.signature',
      headers: { 'Content-Type': 'application/jwt' },
    });

    expect(response.headers).toMatchObject({ 'Content-Type': 'application/jwt', 'Cache-Control': 'no-store' });
    expect(response.text).toBe('header.payload.signature');
    expect(response.body).toBeUndefined();
  });

  it('should describe an empty JSON object when there is no body', () => {
    const response = respondUserInfo({ status: 500 });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({});
  });
});
