import { describe, expect, it } from 'vitest';
import { createProviderConfig } from '../../config';
import { tokenGrantsOf } from '../../feature';
import { refreshToken } from './feature';

describe('refreshToken', () => {
  // OAuth 2.1 §4.3 / RFC 6749 §6: the feature answers the refresh_token grant at the token endpoint.
  it('should answer the refresh_token grant at the token endpoint', () => {
    expect(tokenGrantsOf([refreshToken])).toEqual(['refresh_token']);
  });

  // OAuth 2.1 §4.3.1: refresh tokens are rotated unless the app turns it off.
  it('should rotate refresh tokens by default', () => {
    expect(refreshToken.config).toEqual({ refreshTokenRotationEnabled: true });
    expect(createProviderConfig().refreshTokenRotationEnabled).toBe(true);
  });

  it('should take the rotation setting from the settings of the app', () => {
    const config = createProviderConfig({ refreshTokenRotationEnabled: false });

    expect(config.refreshTokenRotationEnabled).toBe(false);
  });
});
