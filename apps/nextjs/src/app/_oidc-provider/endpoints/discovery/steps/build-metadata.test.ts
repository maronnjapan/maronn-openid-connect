import { describe, expect, it } from 'vitest';
import { rs256Key } from '../../../../../test-support/keys';
import type { ProviderConfig } from '../../../config';
import { createProviderConfig } from '../../../config';
import { buildDiscoveryMetadata } from './build-metadata';

const ISSUER = 'https://op.example.com';

/** The discovery document of a provider with the settings. */
async function metadataFor(settings: Partial<ProviderConfig> = {}) {
  const deps = { config: createProviderConfig({ issuer: ISSUER, ...settings }) };
  return buildDiscoveryMetadata(deps, {
    idTokenSigningKeys: [(await rs256Key()).privateKey],
    userinfoSigningAlgValues: ['RS256'],
  });
}

describe('buildDiscoveryMetadata', () => {
  // FAPI 2.0 Security Profile §5.3.2.1: "shall only support confidential clients".
  describe('token_endpoint_auth_methods_supported', () => {
    it('should advertise none while public clients are supported', async () => {
      const metadata = await metadataFor();

      expect(metadata.token_endpoint_auth_methods_supported).toContain('none');
    });

    // RFC 8705 §2.1.1 / §2.2.1: the mtls feature adds tls_client_auth and self_signed_tls_client_auth to the methods of the base.
    it('should leave none out when only confidential clients are supported', async () => {
      const metadata = await metadataFor({ requireConfidentialClients: true });

      expect(metadata.token_endpoint_auth_methods_supported).toEqual([
        'client_secret_basic',
        'client_secret_post',
        'private_key_jwt',
        'tls_client_auth',
        'self_signed_tls_client_auth',
      ]);
    });
  });

  // FAPI 2.0 Security Profile §5.3.2.1: "shall only issue sender-constrained access tokens".
  describe('response_types_supported', () => {
    it('should advertise the response types with token while Bearer access tokens are issued', async () => {
      const metadata = await metadataFor();

      expect(metadata.response_types_supported).toEqual(
        expect.arrayContaining(['id_token token', 'code token', 'code id_token token']),
      );
    });

    it('should leave the response types with token out when only sender-constrained access tokens are issued', async () => {
      const metadata = await metadataFor({ requireSenderConstrainedAccessTokens: true });

      expect(metadata.response_types_supported).toEqual(['code', 'id_token', 'code id_token']);
    });
  });
});
