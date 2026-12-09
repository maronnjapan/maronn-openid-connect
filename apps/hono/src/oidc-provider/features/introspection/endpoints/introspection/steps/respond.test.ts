import { describe, expect, it } from 'vitest';
import { respondIntrospection } from './respond.js';

describe('respondIntrospection', () => {
  // RFC 7662 §2.2: the answer is never cached.
  it('should answer the JSON body with no-store and no-cache headers', () => {
    const response = respondIntrospection({ status: 200, body: { active: false } });

    expect(response.status).toBe(200);
    expect(response.headers).toEqual({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    expect(response.body).toEqual({ active: false });
    expect(response.text).toBeUndefined();
  });

  // RFC 9701 §5: a signed JWT is answered as is, under its own media type.
  it('should answer a text body with the headers of the response', () => {
    const response = respondIntrospection({
      status: 200,
      text: 'header.payload.signature',
      headers: { 'Content-Type': 'application/token-introspection+jwt' },
    });

    expect(response.headers).toMatchObject({
      'Content-Type': 'application/token-introspection+jwt',
      'Cache-Control': 'no-store',
    });
    expect(response.text).toBe('header.payload.signature');
    expect(response.body).toBeUndefined();
  });

  it('should answer an empty JSON object when the response has no body', () => {
    const response = respondIntrospection({ status: 500 });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({});
  });
});
