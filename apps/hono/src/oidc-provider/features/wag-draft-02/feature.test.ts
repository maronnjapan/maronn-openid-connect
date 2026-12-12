import { describe, expect, it } from 'vitest';
import { wagDraft02 } from './feature.js';

describe('wagDraft02', () => {
  // WAG draft-02 §8: an OP that advertises the profile MUST also list jwt-bearer in grant_types_supported.
  it('should answer the jwt-bearer grant at the token endpoint', () => {
    expect(wagDraft02.token.grants).toEqual(['urn:ietf:params:oauth:grant-type:jwt-bearer']);
  });

  // WAG draft-02 §8; the registered Workload Identity Providers are not disclosed.
  it('should advertise the WAG grant profile in discovery', () => {
    expect(wagDraft02.discovery()).toEqual({
      authorization_grant_profiles_supported: ['urn:ietf:params:oauth:grant-profile:wag'],
    });
  });
});
