import { describe, it, expect } from 'vitest';
import {
  AVAILABLE_FEATURES,
  DEFAULT_FEATURES,
  EXPERIMENTAL_FEATURES,
  EXTENSION_FEATURES,
  enabledFeatureIds,
  featureKeyOf,
  resolveFeatures,
} from '../registry.js';

describe('AVAILABLE_FEATURES', () => {
  it('should list the toggleable features in a stable order', () => {
    expect(AVAILABLE_FEATURES).toEqual([
      'pkce',
      'refresh-token',
      'client-credentials',
      'introspection',
      'revocation',
      'request-object',
      'form-post-response-mode',
      'implicit-flow',
      'hybrid-flow',
      'oauth-authorization-server-metadata',
    ]);
  });
});

describe('EXPERIMENTAL_FEATURES', () => {
  it('should list the experimental features in a stable order', () => {
    expect(EXPERIMENTAL_FEATURES).toEqual([
      'par',
      'token-exchange',
      'jarm',
      'device-authorization-grant',
      'id-jag',
      'wag-draft-02',
      'ciba',
      'jwt-introspection-response',
      'rp-initiated-logout',
      'dynamic-client-registration',
    ]);
  });
});

describe('EXTENSION_FEATURES', () => {
  it('should list the extension features in a stable order', () => {
    expect(EXTENSION_FEATURES).toEqual(['google-login', 'dpop', 'mtls']);
  });
});

describe('DEFAULT_FEATURES', () => {
  it('should enable every stable feature and disable every experimental feature by default', () => {
    expect(DEFAULT_FEATURES).toEqual({
      pkce: true,
      refreshToken: true,
      clientCredentials: true,
      introspection: true,
      revocation: true,
      requestObject: true,
      formPostResponseMode: true,
      implicitFlow: true,
      hybridFlow: true,
      oauthAuthorizationServerMetadata: true,
      par: false,
      tokenExchange: false,
      jarm: false,
      deviceAuthorizationGrant: false,
      idJag: false,
      wagDraft02: false,
      ciba: false,
      jwtIntrospectionResponse: false,
      rpInitiatedLogout: false,
      dynamicClientRegistration: false,
      googleLogin: false,
      dpop: false,
      mtls: false,
    });
  });
});

describe('resolveFeatures', () => {
  describe('defaults', () => {
    it('should return the default feature set when no options are given', () => {
      expect(resolveFeatures({})).toEqual({
        pkce: true,
        refreshToken: true,
        clientCredentials: true,
        introspection: true,
        revocation: true,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: false,
        tokenExchange: false,
        jarm: false,
        deviceAuthorizationGrant: false,
        idJag: false,
        wagDraft02: false,
        ciba: false,
        jwtIntrospectionResponse: false,
        rpInitiatedLogout: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });
  });

  describe('disable', () => {
    it('should disable a single feature', () => {
      expect(resolveFeatures({ disable: ['refresh-token'] })).toEqual({
        pkce: true,
        refreshToken: false,
        clientCredentials: true,
        introspection: true,
        revocation: true,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: false,
        tokenExchange: false,
        jarm: false,
        deviceAuthorizationGrant: false,
        idJag: false,
        wagDraft02: false,
        ciba: false,
        jwtIntrospectionResponse: false,
        rpInitiatedLogout: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });

    it('should disable multiple features', () => {
      expect(
        resolveFeatures({ disable: ['pkce', 'introspection', 'revocation'] }),
      ).toEqual({
        pkce: false,
        refreshToken: true,
        clientCredentials: true,
        introspection: false,
        revocation: false,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: false,
        tokenExchange: false,
        jarm: false,
        deviceAuthorizationGrant: false,
        idJag: false,
        wagDraft02: false,
        ciba: false,
        jwtIntrospectionResponse: false,
        rpInitiatedLogout: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });

    it('should keep an experimental feature disabled when it is listed in disable', () => {
      expect(resolveFeatures({ disable: ['par'] }).par).toBe(false);
    });
  });

  describe('enable', () => {
    it('should keep an explicitly enabled feature enabled', () => {
      expect(resolveFeatures({ enable: ['request-object'] })).toEqual({
        pkce: true,
        refreshToken: true,
        clientCredentials: true,
        introspection: true,
        revocation: true,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: false,
        tokenExchange: false,
        jarm: false,
        deviceAuthorizationGrant: false,
        idJag: false,
        wagDraft02: false,
        ciba: false,
        jwtIntrospectionResponse: false,
        rpInitiatedLogout: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });

    it('should enable an experimental feature only when it is named in enable', () => {
      expect(resolveFeatures({ enable: ['par'] })).toEqual({
        pkce: true,
        refreshToken: true,
        clientCredentials: true,
        introspection: true,
        revocation: true,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: true,
        tokenExchange: false,
        jarm: false,
        deviceAuthorizationGrant: false,
        idJag: false,
        wagDraft02: false,
        ciba: false,
        jwtIntrospectionResponse: false,
        rpInitiatedLogout: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });

    it('should enable every experimental and extension feature named in enable', () => {
      expect(
        resolveFeatures({
          enable: [
            'par',
            'token-exchange',
            'jarm',
            'device-authorization-grant',
            'id-jag',
            'wag-draft-02',
            'ciba',
            'jwt-introspection-response',
            'rp-initiated-logout',
            'dynamic-client-registration',
            'google-login',
            'dpop',
            'mtls',
          ],
        }),
      ).toEqual({
        pkce: true,
        refreshToken: true,
        clientCredentials: true,
        introspection: true,
        revocation: true,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: true,
        tokenExchange: true,
        jarm: true,
        deviceAuthorizationGrant: true,
        idJag: true,
        wagDraft02: true,
        ciba: true,
        jwtIntrospectionResponse: true,
        rpInitiatedLogout: true,
        dynamicClientRegistration: true,
        googleLogin: true,
        dpop: true,
        mtls: true,
      });
    });

    it('should keep stable features untouched when an experimental feature is enabled alongside a disable', () => {
      expect(resolveFeatures({ enable: ['par'], disable: ['revocation'] })).toEqual({
        pkce: true,
        refreshToken: true,
        clientCredentials: true,
        introspection: true,
        revocation: false,
        requestObject: true,
        formPostResponseMode: true,
        implicitFlow: true,
        hybridFlow: true,
        oauthAuthorizationServerMetadata: true,
        par: true,
        tokenExchange: false,
        jarm: false,
        deviceAuthorizationGrant: false,
        idJag: false,
        wagDraft02: false,
        ciba: false,
        jwtIntrospectionResponse: false,
        rpInitiatedLogout: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });
  });

  describe('validation errors', () => {
    it('should reject an unknown feature name in disable', () => {
      expect(() => resolveFeatures({ disable: ['unknown-feature'] })).toThrow(
        'Unknown feature: "unknown-feature". Available features: pkce, refresh-token, client-credentials, introspection, revocation, request-object, form-post-response-mode, implicit-flow, hybrid-flow, oauth-authorization-server-metadata. Experimental features (disabled by default): par',
      );
    });

    it('should reject an unknown feature name in enable', () => {
      expect(() => resolveFeatures({ enable: ['self-issued'] })).toThrow(
        'Unknown feature: "self-issued". Available features: pkce, refresh-token, client-credentials, introspection, revocation, request-object, form-post-response-mode, implicit-flow, hybrid-flow, oauth-authorization-server-metadata. Experimental features (disabled by default): par',
      );
    });

    it('should reject a feature listed in both enable and disable', () => {
      expect(() =>
        resolveFeatures({ enable: ['pkce'], disable: ['pkce'] }),
      ).toThrow('Feature "pkce" cannot be both enabled and disabled');
    });

    // RFC 9701 rides on the RFC 7662 endpoint: without introspection there is
    // nowhere to answer with the JWT, so the combination is rejected up front.
    it('should reject jwt-introspection-response combined with a disabled introspection feature', () => {
      expect(() =>
        resolveFeatures({ enable: ['jwt-introspection-response'], disable: ['introspection'] }),
      ).toThrow(
        'Feature "jwt-introspection-response" requires the introspection feature: ' +
          'the RFC 9701 JWT response is returned by the RFC 7662 introspection endpoint, ' +
          'which is not generated when introspection is disabled',
      );
    });
  });

  // The transaction cookie is how every generated OP finds its authorization
  // transaction, so the opt-in that used to add it on top is gone.
  it('should reject the removed transaction-binding feature', () => {
    expect(() => resolveFeatures({ enable: ['transaction-binding'] })).toThrow(
      'Unknown feature: "transaction-binding".',
    );
  });
});

describe('featureKeyOf', () => {
  it('should turn a feature id into its OidcFeatureConfig key', () => {
    expect([featureKeyOf('pkce'), featureKeyOf('refresh-token'), featureKeyOf('device-authorization-grant')]).toEqual([
      'pkce',
      'refreshToken',
      'deviceAuthorizationGrant',
    ]);
  });

  // The id of a feature that follows one revision of a draft ends in the number of the revision.
  it('should drop the hyphen before a digit', () => {
    expect(featureKeyOf('wag-draft-02')).toBe('wagDraft02');
  });
});

describe('enabledFeatureIds', () => {
  it('should list a feature whose id ends in a number when its key is on', () => {
    expect(enabledFeatureIds({ ...DEFAULT_FEATURES, wagDraft02: true })).toContain('wag-draft-02');
  });

  it('should leave the experimental features out by default', () => {
    expect(enabledFeatureIds(DEFAULT_FEATURES)).toEqual([...AVAILABLE_FEATURES]);
  });
});
