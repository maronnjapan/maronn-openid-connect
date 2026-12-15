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
      'token-exchange',
      'device-authorization-grant',
      'id-jag',
      'wag-draft-02',
    ]);
  });
});

describe('EXTENSION_FEATURES', () => {
  it('should list the extension features in a stable order', () => {
    expect(EXTENSION_FEATURES).toEqual([
      'google-login',
      'dpop',
      'mtls',
      'par',
      'jarm',
      'ciba',
      'jwt-introspection-response',
      'dynamic-client-registration',
      'rp-initiated-logout',
      'backchannel-logout',
      'frontchannel-logout',
      'session-management',
    ]);
  });
});

describe('DEFAULT_FEATURES', () => {
  it('should enable every stable feature and disable every optional feature by default', () => {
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
      backchannelLogout: false,
      frontchannelLogout: false,
      sessionManagement: false,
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
        backchannelLogout: false,
        frontchannelLogout: false,
        sessionManagement: false,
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
        backchannelLogout: false,
        frontchannelLogout: false,
        sessionManagement: false,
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
        backchannelLogout: false,
        frontchannelLogout: false,
        sessionManagement: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });

    it('should keep an extension disabled when it is listed in disable', () => {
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
        backchannelLogout: false,
        frontchannelLogout: false,
        sessionManagement: false,
        dynamicClientRegistration: false,
        googleLogin: false,
        dpop: false,
        mtls: false,
      });
    });

    it('should enable an extension only when it is named in enable', () => {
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
        backchannelLogout: false,
        frontchannelLogout: false,
        sessionManagement: false,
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
            'backchannel-logout',
            'frontchannel-logout',
            'session-management',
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
        backchannelLogout: true,
        frontchannelLogout: true,
        sessionManagement: true,
        dynamicClientRegistration: true,
        googleLogin: true,
        dpop: true,
        mtls: true,
      });
    });

    it('should keep stable features untouched when an extension is enabled alongside a disable', () => {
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
        backchannelLogout: false,
        frontchannelLogout: false,
        sessionManagement: false,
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
        'Unknown feature: "unknown-feature". Available features: pkce, refresh-token, client-credentials, introspection, revocation, request-object, form-post-response-mode, implicit-flow, hybrid-flow, oauth-authorization-server-metadata. Experimental features (disabled by default): token-exchange',
      );
    });

    it('should reject an unknown feature name in enable', () => {
      expect(() => resolveFeatures({ enable: ['self-issued'] })).toThrow(
        'Unknown feature: "self-issued". Available features: pkce, refresh-token, client-credentials, introspection, revocation, request-object, form-post-response-mode, implicit-flow, hybrid-flow, oauth-authorization-server-metadata. Experimental features (disabled by default): token-exchange',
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

    // Back-Channel Logout 1.0 §2.3: the Logout Tokens are sent when the end session endpoint ends a session.
    it('should reject backchannel-logout without rp-initiated-logout, and accept the two together', () => {
      expect(() => resolveFeatures({ enable: ['backchannel-logout'] })).toThrow(
        'Feature "backchannel-logout" requires the rp-initiated-logout feature: ' +
          'the Logout Tokens are sent when the end session endpoint of rp-initiated-logout ends a browser session, ' +
          'and that endpoint is not generated when rp-initiated-logout is disabled',
      );
      expect(resolveFeatures({ enable: ['rp-initiated-logout', 'backchannel-logout'] })).toMatchObject({
        rpInitiatedLogout: true,
        backchannelLogout: true,
      });
    });

    // Front-Channel Logout 1.0 §3: the page of the end session endpoint opens the logout URIs when it ends a session.
    it('should reject frontchannel-logout without rp-initiated-logout, and accept the two together', () => {
      expect(() => resolveFeatures({ enable: ['frontchannel-logout'] })).toThrow(
        'Feature "frontchannel-logout" requires the rp-initiated-logout feature: ' +
          'the logout URIs are opened by the page of the end session endpoint of rp-initiated-logout when it ends a browser session, ' +
          'and that endpoint is not generated when rp-initiated-logout is disabled',
      );
      expect(resolveFeatures({ enable: ['rp-initiated-logout', 'frontchannel-logout'] })).toMatchObject({
        rpInitiatedLogout: true,
        frontchannelLogout: true,
      });
    });

    // Session Management 1.0 §3.2: the browser state the iframe compares changes when the end session endpoint ends a session.
    it('should reject session-management without rp-initiated-logout, and accept the two together', () => {
      expect(() => resolveFeatures({ enable: ['session-management'] })).toThrow(
        'Feature "session-management" requires the rp-initiated-logout feature: ' +
          'the browser state the check_session_iframe compares changes when the end session endpoint of rp-initiated-logout ends a browser session, ' +
          'and that endpoint is not generated when rp-initiated-logout is disabled',
      );
      expect(resolveFeatures({ enable: ['rp-initiated-logout', 'session-management'] })).toMatchObject({
        rpInitiatedLogout: true,
        sessionManagement: true,
      });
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

  it('should leave the optional features out by default', () => {
    expect(enabledFeatureIds(DEFAULT_FEATURES)).toEqual([...AVAILABLE_FEATURES]);
  });
});
