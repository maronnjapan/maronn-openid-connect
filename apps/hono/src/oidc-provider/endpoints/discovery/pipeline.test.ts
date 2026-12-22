import { describe, expect, it } from 'vitest';
import { requestTo } from '../../../test-support/context.js';
import { rs256Key, staticKeyProvider } from '../../../test-support/keys.js';
import { es256Key, providerApp } from '../../../test-support/screens.js';
import { createEmptyDatabase } from '../../db/memory/database.js';

const DISCOVERY_PATH = '/.well-known/openid-configuration';

describe('discoveryRoute', () => {
  // OIDC Discovery 1.0 §4.2 / RFC 8414 §3.2: a 200 JSON document; RFC 9111 §5.2: cacheable.
  it('should answer 200 with the metadata as JSON cacheable for 3600 seconds', async () => {
    const app = await providerApp(createEmptyDatabase());

    const response = await app.request(requestTo(DISCOVERY_PATH));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
  });

  // OIDC Discovery 1.0 §3: the members of every provider, then those of the enabled features.
  it('should answer the metadata of the provider and its enabled features on the configured issuer', async () => {
    const app = await providerApp(createEmptyDatabase());

    const response = await app.request(requestTo(DISCOVERY_PATH));

    expect(await response.json()).toEqual({
      issuer: 'https://op.example.com',
      authorization_endpoint: 'https://op.example.com/authorize',
      token_endpoint: 'https://op.example.com/token',
      jwks_uri: 'https://op.example.com/.well-known/jwks.json',
      response_types_supported: ['code', 'id_token', 'id_token token', 'code id_token', 'code token', 'code id_token token'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
      userinfo_endpoint: 'https://op.example.com/userinfo',
      scopes_supported: ['openid', 'profile', 'email', 'address', 'phone', 'offline_access'],
      claims_supported: [
        'sub',
        'iss',
        'aud',
        'exp',
        'iat',
        'auth_time',
        'nonce',
        'acr',
        'amr',
        'azp',
        'at_hash',
        'name',
        'family_name',
        'given_name',
        'middle_name',
        'nickname',
        'preferred_username',
        'profile',
        'picture',
        'website',
        'gender',
        'birthdate',
        'zoneinfo',
        'locale',
        'updated_at',
        'email',
        'email_verified',
        'address',
        'phone_number',
        'phone_number_verified',
        // OIDC Core 1.0 §3.3.2.11: the hybrid-flow feature adds c_hash.
        'c_hash',
        // Back-Channel Logout 1.0 §2.1 / Front-Channel Logout 1.0 §3: the backchannel-logout and frontchannel-logout
        // features add sid, listed once.
        'sid',
      ],
      claim_types_supported: ['normal'],
      userinfo_signing_alg_values_supported: ['RS256'],
      grant_types_supported: [
        'authorization_code',
        'refresh_token',
        'client_credentials',
        'urn:ietf:params:oauth:grant-type:token-exchange',
        'urn:ietf:params:oauth:grant-type:device_code',
        'urn:ietf:params:oauth:grant-type:jwt-bearer',
        'urn:openid:params:grant-type:ciba',
        'implicit',
      ],
      // RFC 8705 §2.1.1 / §2.2.1: the mtls feature adds tls_client_auth and self_signed_tls_client_auth.
      token_endpoint_auth_methods_supported: [
        'client_secret_basic',
        'client_secret_post',
        'private_key_jwt',
        'none',
        'tls_client_auth',
        'self_signed_tls_client_auth',
      ],
      token_endpoint_auth_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      response_modes_supported: ['query', 'form_post', 'fragment', 'query.jwt', 'jwt'],
      claims_parameter_supported: true,
      request_parameter_supported: true,
      request_uri_parameter_supported: true,
      authorization_response_iss_parameter_supported: true,
      code_challenge_methods_supported: ['S256'],
      introspection_endpoint: 'https://op.example.com/introspect',
      introspection_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'private_key_jwt'],
      introspection_endpoint_auth_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      revocation_endpoint: 'https://op.example.com/revoke',
      revocation_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'private_key_jwt'],
      revocation_endpoint_auth_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      request_object_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      require_request_uri_registration: false,
      pushed_authorization_request_endpoint: 'https://op.example.com/par',
      authorization_signing_alg_values_supported: ['RS256'],
      device_authorization_endpoint: 'https://op.example.com/device_authorization',
      identity_chaining_requested_token_types_supported: ['urn:ietf:params:oauth:token-type:id-jag'],
      // ID-JAG draft §7.2 and WAG draft-02 §8: the id-jag and the wag-draft-02 features each add their profile.
      authorization_grant_profiles_supported: [
        'urn:ietf:params:oauth:grant-profile:id-jag',
        'urn:ietf:params:oauth:grant-profile:wag',
      ],
      backchannel_token_delivery_modes_supported: ['poll'],
      backchannel_authentication_endpoint: 'https://op.example.com/backchannel_authentication',
      introspection_signing_alg_values_supported: ['RS256'],
      end_session_endpoint: 'https://op.example.com/logout',
      // Back-Channel Logout 1.0 §2.1: the backchannel-logout feature.
      backchannel_logout_supported: true,
      backchannel_logout_session_supported: true,
      // Front-Channel Logout 1.0 §3: the frontchannel-logout feature.
      frontchannel_logout_supported: true,
      frontchannel_logout_session_supported: true,
      // Session Management 1.0 §3.3: the session-management feature.
      check_session_iframe: 'https://op.example.com/session/check',
      registration_endpoint: 'https://op.example.com/register',
      dpop_signing_alg_values_supported: ['ES256', 'ES384', 'ES512', 'PS256', 'PS384', 'PS512', 'RS256', 'RS384', 'RS512', 'EdDSA'],
      // RFC 8705 §3.3: the mtls feature issues certificate-bound access tokens.
      tls_client_certificate_bound_access_tokens: true,
    });
  });

  // OIDC Discovery 1.0 §3: issuer and every endpoint follow config.issuer, not the request URL.
  it('should build the issuer and every endpoint on another configured issuer', async () => {
    const app = await providerApp(createEmptyDatabase(), { config: { issuer: 'http://localhost:4000' } });

    const response = await app.request(requestTo(DISCOVERY_PATH));

    expect(await response.json()).toMatchObject({
      issuer: 'http://localhost:4000',
      authorization_endpoint: 'http://localhost:4000/authorize',
      token_endpoint: 'http://localhost:4000/token',
      userinfo_endpoint: 'http://localhost:4000/userinfo',
      jwks_uri: 'http://localhost:4000/.well-known/jwks.json',
      introspection_endpoint: 'http://localhost:4000/introspect',
      revocation_endpoint: 'http://localhost:4000/revoke',
      pushed_authorization_request_endpoint: 'http://localhost:4000/par',
      device_authorization_endpoint: 'http://localhost:4000/device_authorization',
      backchannel_authentication_endpoint: 'http://localhost:4000/backchannel_authentication',
      end_session_endpoint: 'http://localhost:4000/logout',
      check_session_iframe: 'http://localhost:4000/session/check',
      registration_endpoint: 'http://localhost:4000/register',
    });
  });

  // OIDC Core 1.0 §15.1 (ID Token) and §5.3.2 (UserInfo): the algorithms of the registered key sets.
  it('should advertise the algorithms of the registered ID Token and UserInfo key sets', async () => {
    const app = await providerApp(createEmptyDatabase(), {
      idTokenSigningKeyProvider: staticKeyProvider(await rs256Key(), await es256Key()),
      userinfoSigningKeyProvider: staticKeyProvider(await es256Key()),
    });

    const response = await app.request(requestTo(DISCOVERY_PATH));

    expect(await response.json()).toMatchObject({
      id_token_signing_alg_values_supported: ['RS256', 'ES256'],
      userinfo_signing_alg_values_supported: ['ES256'],
    });
  });
  // FAPI 2.0 Security Profile §5.3.2.1: the settings of the profile narrow what the OP advertises.
  it('should advertise none as a client authentication method and every response type while the settings of FAPI 2.0 are off', async () => {
    const app = await providerApp(createEmptyDatabase());

    const metadata = (await (await app.request(requestTo(DISCOVERY_PATH))).json()) as Record<string, unknown>;

    expect(metadata['token_endpoint_auth_methods_supported']).toEqual([
      'client_secret_basic',
      'client_secret_post',
      'private_key_jwt',
      'none',
      'tls_client_auth',
      'self_signed_tls_client_auth',
    ]);
    expect(metadata['response_types_supported']).toContain('code id_token token');
  });

  it('should leave none out of token_endpoint_auth_methods_supported when only confidential clients are supported', async () => {
    const app = await providerApp(createEmptyDatabase(), { config: { requireConfidentialClients: true } });

    const metadata = (await (await app.request(requestTo(DISCOVERY_PATH))).json()) as Record<string, unknown>;

    expect(metadata['token_endpoint_auth_methods_supported']).toEqual([
      'client_secret_basic',
      'client_secret_post',
      'private_key_jwt',
      'tls_client_auth',
      'self_signed_tls_client_auth',
    ]);
  });

  it('should leave the response types with token out of response_types_supported when only sender-constrained access tokens are issued', async () => {
    const app = await providerApp(createEmptyDatabase(), { config: { requireSenderConstrainedAccessTokens: true } });

    const metadata = (await (await app.request(requestTo(DISCOVERY_PATH))).json()) as Record<string, unknown>;

    expect(metadata['response_types_supported']).toEqual(['code', 'id_token', 'code id_token']);
  });

  // RFC 8705 §5: the aliases of the endpoints for clients of mutual TLS, published by the mtls feature.
  it('should advertise the aliases of the settings in mtls_endpoint_aliases', async () => {
    const app = await providerApp(createEmptyDatabase(), {
      config: { mtlsEndpointAliases: { token_endpoint: 'https://mtls.op.example.com/token', authorization_endpoint: 'https://mtls.op.example.com/authorize' } },
    });

    const metadata = (await (await app.request(requestTo(DISCOVERY_PATH))).json()) as Record<string, unknown>;

    expect(metadata['mtls_endpoint_aliases']).toEqual({ token_endpoint: 'https://mtls.op.example.com/token' });
  });

  it('should not advertise mtls_endpoint_aliases when the settings name no alias', async () => {
    const app = await providerApp(createEmptyDatabase());

    const metadata = (await (await app.request(requestTo(DISCOVERY_PATH))).json()) as Record<string, unknown>;

    expect(metadata).not.toHaveProperty('mtls_endpoint_aliases');
  });
});
