import { describe, expect, it } from 'vitest';
// Import the provider's module first, as the app does: it loads
// features/enabled.ts, which loads the Implicit Flow. The Implicit Flow reads
// features/enabled.ts back (the sid and the logged-in clients), so loading it
// first would define the feature before its handler.
import { responseTypeHandlerOf, supportedResponseTypes } from './response-type.js';
import { implicitResponseTypeHandler } from '../../features/implicit-flow/response-type.js';

describe('supportedResponseTypes', () => {
  // OIDC Discovery 1.0 §3: code, then the response types of the enabled features.
  it('should return code followed by the response types of the Implicit Flow and of the Hybrid Flow', () => {
    expect(supportedResponseTypes({ requireSenderConstrainedAccessTokens: false })).toEqual([
      'code',
      'id_token',
      'id_token token',
      'code id_token',
      'code token',
      'code id_token token',
    ]);
  });

  // FAPI 2.0 Security Profile §5.3.2.1: an access token from the authorization endpoint cannot be sender-constrained.
  it('should leave out the response types that return an access token when only sender-constrained access tokens are issued', () => {
    expect(supportedResponseTypes({ requireSenderConstrainedAccessTokens: true })).toEqual(['code', 'id_token', 'code id_token']);
  });
});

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
