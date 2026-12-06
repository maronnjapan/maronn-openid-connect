import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../test-support/context.js';
import { introspectionJwtRequestOf } from './request.js';

describe('introspectionJwtRequestOf', () => {
  it('should return the Accept header as it was sent', () => {
    const request = requestTo('/introspect', {
      method: 'POST',
      headers: { Accept: 'application/json, application/token-introspection+jwt;q=0.9' },
    });

    expect(introspectionJwtRequestOf(request)).toEqual({
      accept: 'application/json, application/token-introspection+jwt;q=0.9',
    });
  });

  it('should return a null accept for a request without an Accept header', () => {
    expect(introspectionJwtRequestOf(requestTo('/introspect', { method: 'POST' }))).toEqual({ accept: null });
  });
});
