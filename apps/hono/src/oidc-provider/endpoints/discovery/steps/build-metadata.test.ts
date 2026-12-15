import { describe, expect, it } from 'vitest';
import { rs256Key } from '../../../../test-support/keys.js';
import { es256Key } from '../../../../test-support/screens.js';
import { createProviderConfig, type ProviderConfig } from '../../../config.js';
import { buildDiscoveryMetadata } from './build-metadata.js';

const ISSUER = 'https://op.example.com';

async function metadataFor(
  input: { userinfoSigningAlgValues?: string[]; config?: Partial<ProviderConfig> } = {},
) {
  const deps = { config: createProviderConfig({ issuer: ISSUER, ...input.config }) };
  return buildDiscoveryMetadata(deps, {
    idTokenSigningKeys: [(await rs256Key()).privateKey, (await es256Key()).privateKey],
    userinfoSigningAlgValues: input.userinfoSigningAlgValues ?? ['RS256'],
  });
}

describe('buildDiscoveryMetadata', () => {
  it('should advertise only the allowed client authentication and response signing methods', async () => {
    const methods = ['private_key_jwt', 'tls_client_auth'];
    const metadata = await metadataFor({ config: { allowedClientAuthMethods: methods, requiredResponseSigningAlg: 'ES256' } });

    expect(metadata.token_endpoint_auth_methods_supported).toEqual(methods);
    expect(metadata.introspection_endpoint_auth_methods_supported).toEqual(methods);
    expect(metadata.revocation_endpoint_auth_methods_supported).toEqual(methods);
    expect(metadata.id_token_signing_alg_values_supported).toEqual(['ES256']);
    expect(metadata.userinfo_signing_alg_values_supported).toEqual(['ES256']);
  });

  describe('Provider endpoints', () => {
    // OIDC Discovery 1.0 §3: every endpoint is built on the issuer.
    it('should build the endpoints of every provider on config.issuer', async () => {
      expect(await metadataFor()).toMatchObject({
        issuer: ISSUER,
        authorization_endpoint: 'https://op.example.com/authorize',
        token_endpoint: 'https://op.example.com/token',
        userinfo_endpoint: 'https://op.example.com/userinfo',
        jwks_uri: 'https://op.example.com/.well-known/jwks.json',
      });
    });

    it('should add the endpoints of the enabled features', async () => {
      expect(await metadataFor()).toMatchObject({
        introspection_endpoint: 'https://op.example.com/introspect',
        revocation_endpoint: 'https://op.example.com/revoke',
        pushed_authorization_request_endpoint: 'https://op.example.com/par',
        device_authorization_endpoint: 'https://op.example.com/device_authorization',
        backchannel_authentication_endpoint: 'https://op.example.com/backchannel_authentication',
        end_session_endpoint: 'https://op.example.com/logout',
        registration_endpoint: 'https://op.example.com/register',
      });
    });
  });

  describe('Supported values', () => {
    // OIDC Core 1.0 §15.1: derived from the ID Token keys, each algorithm once.
    it('should derive id_token_signing_alg_values_supported from the ID Token keys', async () => {
      expect((await metadataFor()).id_token_signing_alg_values_supported).toEqual(['RS256', 'ES256']);
    });

    // The implicit grant of the implicit-flow feature is not a grant of the
    // token endpoint, so it comes after them, from the discovery entry of its feature.ts.
    it('should merge the grants of the features after authorization_code, each once', async () => {
      expect((await metadataFor()).grant_types_supported).toEqual([
        'authorization_code',
        'refresh_token',
        'client_credentials',
        'urn:ietf:params:oauth:grant-type:token-exchange',
        'urn:ietf:params:oauth:grant-type:device_code',
        'urn:ietf:params:oauth:grant-type:jwt-bearer',
        'urn:openid:params:grant-type:ciba',
        'implicit',
      ]);
    });

    // OIDC Core 1.0 §3.2.2.1 (implicit-flow feature) / §3.3.1.1 (hybrid-flow
    // feature): authorize.responseTypes of the features, in their order.
    it('should advertise code and the response types the features answer', async () => {
      expect((await metadataFor()).response_types_supported).toEqual([
        'code',
        'id_token',
        'id_token token',
        'code id_token',
        'code token',
        'code id_token token',
      ]);
    });

    // OIDC Core 1.0 §3.3.2.11 (hybrid-flow feature) and Back-Channel Logout 1.0 §2.1 / Front-Channel Logout 1.0 §3
    // (backchannel-logout and frontchannel-logout features): c_hash and sid join the claims of the provider, in the
    // order of the features, sid once.
    it('should merge the claims the features advertise after those of the provider', async () => {
      const claims = (await metadataFor()).claims_supported as string[];

      expect(claims.slice(-4)).toEqual(['phone_number', 'phone_number_verified', 'c_hash', 'sid']);
    });

    // OIDC Core 1.0 §11 (refresh-token feature) / Form Post Response Mode, the
    // fragment of the Implicit Flow and JARM §4.
    it('should merge the scopes and response modes the features advertise', async () => {
      const metadata = await metadataFor();

      expect(metadata.scopes_supported).toEqual(['openid', 'profile', 'email', 'address', 'phone', 'offline_access']);
      expect(metadata.response_modes_supported).toEqual(['query', 'form_post', 'fragment', 'query.jwt', 'jwt']);
    });

    // OIDC Core 1.0 §6.1 / §6.2: the request-object feature replaces
    // request_parameter_supported: false and request_uri_parameter_supported: false.
    it('should let a feature replace a member that is not an array', async () => {
      expect(await metadataFor()).toMatchObject({
        request_parameter_supported: true,
        request_uri_parameter_supported: true,
        require_request_uri_registration: false,
        request_object_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      });
    });

    // RFC 7636 / OAuth 2.1 §4.1.1 and RFC 9207 §3.
    it('should advertise S256 and the iss authorization response parameter', async () => {
      expect(await metadataFor()).toMatchObject({
        code_challenge_methods_supported: ['S256'],
        authorization_response_iss_parameter_supported: true,
        claims_parameter_supported: true,
        claim_types_supported: ['normal'],
        // RFC 8705 §2.1.1 / §2.2.1: the mtls feature adds tls_client_auth and self_signed_tls_client_auth to the methods of the base.
        token_endpoint_auth_methods_supported: [
          'client_secret_basic',
          'client_secret_post',
          'private_key_jwt',
          'none',
          'tls_client_auth',
          'self_signed_tls_client_auth',
        ],
        // OIDC Discovery 1.0 §3 / RFC 8414 §2: the algs of private_key_jwt (OIDC Core 1.0 §9), without none.
        token_endpoint_auth_signing_alg_values_supported: ['RS256', 'RS384', 'RS512', 'ES256', 'ES384', 'ES512'],
      });
    });

    // OIDC Discovery 1.0 §3: an empty array member is omitted.
    it('should omit userinfo_signing_alg_values_supported when no UserInfo key is registered', async () => {
      expect(await metadataFor({ userinfoSigningAlgValues: [] })).not.toHaveProperty(
        'userinfo_signing_alg_values_supported',
      );
    });

    // OIDC Discovery 1.0 §4.2 / RFC 8414 §3.2: claims with zero elements MUST be
    // omitted, the arrays the features contribute from the configuration included.
    it('should omit an array of zero elements that a feature contributes', async () => {
      const metadata = await metadataFor({
        config: { requestObjectSigningAlgValuesSupported: [], allowUnsignedRequestObject: false },
      });

      expect(metadata).not.toHaveProperty('request_object_signing_alg_values_supported');
      expect(metadata.request_parameter_supported).toBe(true);
    });
  });

  it('should reject an empty ID Token key set', () => {
    const deps = { config: createProviderConfig({ issuer: ISSUER }) };

    expect(() => buildDiscoveryMetadata(deps, { idTokenSigningKeys: [], userinfoSigningAlgValues: [] })).toThrow(
      'idTokenSigningKeys must not be empty',
    );
  });
});
