import { describe, expect, it } from 'vitest';
import { implicitResponseTypeHandler } from '../../features/implicit-flow/response-type.js';
import { responseTypeHandlerOf } from './response-type.js';

describe('responseTypeHandlerOf', () => {
  it('should return the handler of the feature that answers the response type', () => {
    expect(responseTypeHandlerOf('id_token')).toBe(implicitResponseTypeHandler);
    expect(responseTypeHandlerOf('id_token token')).toBe(implicitResponseTypeHandler);
  });

  // The provider answers code itself; core's normalizeResponseType() writes
  // the values a handler is looked up by.
  it('should return undefined for code and for a value that is not normalized', () => {
    expect(responseTypeHandlerOf('code')).toBeUndefined();
    expect(responseTypeHandlerOf('token id_token')).toBeUndefined();
  });
});
