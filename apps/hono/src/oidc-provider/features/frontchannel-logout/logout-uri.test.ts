import { describe, expect, it } from 'vitest';
import { buildFrontChannelLogoutUri, isRegistrableFrontChannelLogoutUri } from './logout-uri.js';

describe('buildFrontChannelLogoutUri', () => {
  // Front-Channel Logout 1.0 §2: the OP MAY add iss and sid, and if either is
  // included both MUST be; the registered query component is retained.
  describe('iss and sid', () => {
    it('should add both iss and sid and keep the registered query', () => {
      expect(
        buildFrontChannelLogoutUri({
          logoutUri: 'https://rp.example/logout?from=op',
          issuer: 'https://op.example',
          sessionId: 'sid-1',
        }),
      ).toBe('https://rp.example/logout?from=op&iss=https%3A%2F%2Fop.example&sid=sid-1');
    });

    it('should return the registered URI unchanged without iss and sid', () => {
      expect(buildFrontChannelLogoutUri({ logoutUri: 'https://rp.example/logout' })).toBe('https://rp.example/logout');
    });

    it('should refuse to add only one of iss and sid', () => {
      expect(() => buildFrontChannelLogoutUri({ logoutUri: 'https://rp.example/logout', issuer: 'https://op.example' })).toThrow(TypeError);
    });
  });
});

describe('isRegistrableFrontChannelLogoutUri', () => {
  const redirectUris = ['https://rp.example/callback'];

  // §2: the domain, port and scheme MUST be those of a registered redirect URI.
  describe('Origin of a redirect URI', () => {
    it('should accept a URI on the origin of a registered redirect URI', () => {
      expect(isRegistrableFrontChannelLogoutUri('https://rp.example/logout?x=1', { redirectUris, allowHttp: false })).toBe(true);
    });

    it('should reject a URI on another host or port', () => {
      expect(isRegistrableFrontChannelLogoutUri('https://other.example/logout', { redirectUris, allowHttp: false })).toBe(false);
      expect(isRegistrableFrontChannelLogoutUri('https://rp.example:8443/logout', { redirectUris, allowHttp: false })).toBe(false);
    });
  });

  // §2: an absolute URI without a fragment; http only where the OP allows it
  // for a confidential client.
  describe('Form of the URI', () => {
    it('should reject a relative URI and a URI with a fragment', () => {
      expect(isRegistrableFrontChannelLogoutUri('/logout', { redirectUris, allowHttp: false })).toBe(false);
      expect(isRegistrableFrontChannelLogoutUri('https://rp.example/logout#x', { redirectUris, allowHttp: false })).toBe(false);
    });

    it('should accept http only when it is allowed', () => {
      const httpRedirect = ['http://rp.example/callback'];

      expect(isRegistrableFrontChannelLogoutUri('http://rp.example/logout', { redirectUris: httpRedirect, allowHttp: false })).toBe(false);
      expect(isRegistrableFrontChannelLogoutUri('http://rp.example/logout', { redirectUris: httpRedirect, allowHttp: true })).toBe(true);
    });
  });
});
