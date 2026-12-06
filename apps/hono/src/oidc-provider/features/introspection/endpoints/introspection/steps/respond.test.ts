import { describe, expect, it } from 'vitest';
import { respondIntrospection } from './respond.js';

describe('respondIntrospection', () => {
  // RFC 7662 §2.2: the answer is never cached.
  it('should keep the status and the JSON body and add the no-store and no-cache headers', () => {
    const response = respondIntrospection({ status: 200, body: { active: false } });

    expect(response).toEqual({
      status: 200,
      body: { active: false },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    });
  });

  // RFC 9701 §5: a signed JWT is answered as is, under its own media type.
  it('should keep a text body and the headers of the response beside the no-store pair', () => {
    const response = respondIntrospection({
      status: 200,
      text: 'header.payload.signature',
      headers: { 'Content-Type': 'application/token-introspection+jwt' },
    });

    expect(response).toEqual({
      status: 200,
      text: 'header.payload.signature',
      headers: {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
        'Content-Type': 'application/token-introspection+jwt',
      },
    });
  });

  it('should answer an empty JSON object when the response has no body', () => {
    const response = respondIntrospection({ status: 500 });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({});
  });
});
