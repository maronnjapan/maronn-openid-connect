import { describe, expect, it } from 'vitest';
import { createProviderConfig } from '../../config.js';
import { discoveryOf } from '../feature.js';
import { mtls } from './feature.js';

const ISSUER = 'https://op.example.com';

describe('mtls', () => {
  // RFC 8705 §3.3: the server metadata that signals certificate-bound access tokens.
  it('should advertise tls_client_certificate_bound_access_tokens, and no aliases when the settings name none', () => {
    const config = createProviderConfig({ issuer: ISSUER });

    expect(discoveryOf([mtls], {}, ISSUER, config)).toEqual({
      tls_client_certificate_bound_access_tokens: true,
      token_endpoint_auth_methods_supported: ['tls_client_auth', 'self_signed_tls_client_auth'],
    });
  });

  // RFC 8705 §2.2.1: self_signed_tls_client_auth, a client authentication method of the token endpoint.
  it('should advertise self_signed_tls_client_auth as a client authentication method of the token endpoint', () => {
    const config = createProviderConfig({ issuer: ISSUER });

    expect(discoveryOf([mtls], {}, ISSUER, config)['token_endpoint_auth_methods_supported']).toContain('self_signed_tls_client_auth');
  });

  // RFC 8705 §2.1.1: tls_client_auth, a client authentication method of the token endpoint.
  it('should advertise tls_client_auth as a client authentication method of the token endpoint', () => {
    const config = createProviderConfig({ issuer: ISSUER });

    expect(discoveryOf([mtls], {}, ISSUER, config)['token_endpoint_auth_methods_supported']).toContain('tls_client_auth');
  });

  // RFC 8414 §2: the method joins the methods the OP already advertises, each listed once.
  it('should add the two methods of mutual TLS to the client authentication methods already advertised', () => {
    const config = createProviderConfig({ issuer: ISSUER });
    const metadata = { token_endpoint_auth_methods_supported: ['client_secret_basic', 'private_key_jwt', 'self_signed_tls_client_auth'] };

    expect(discoveryOf([mtls], metadata, ISSUER, config)['token_endpoint_auth_methods_supported']).toEqual([
      'client_secret_basic',
      'private_key_jwt',
      'self_signed_tls_client_auth',
      'tls_client_auth',
    ]);
  });

  // RFC 8705 §5: mtls_endpoint_aliases, a JSON object of the endpoints a client of mutual TLS calls.
  it('should advertise the aliases of the settings in mtls_endpoint_aliases', () => {
    const config = createProviderConfig({
      issuer: ISSUER,
      mtlsEndpointAliases: { token_endpoint: 'https://mtls.op.example.com/token', userinfo_endpoint: 'https://mtls.op.example.com/userinfo' },
    });

    expect(discoveryOf([mtls], {}, ISSUER, config)).toEqual({
      tls_client_certificate_bound_access_tokens: true,
      token_endpoint_auth_methods_supported: ['tls_client_auth', 'self_signed_tls_client_auth'],
      mtls_endpoint_aliases: { token_endpoint: 'https://mtls.op.example.com/token', userinfo_endpoint: 'https://mtls.op.example.com/userinfo' },
    });
  });

  // RFC 8705 §5: an alias of an endpoint a client does not call directly has no meaning.
  it('should leave the alias of the authorization endpoint out of mtls_endpoint_aliases', () => {
    const config = createProviderConfig({
      issuer: ISSUER,
      mtlsEndpointAliases: { authorization_endpoint: 'https://mtls.op.example.com/authorize', token_endpoint: 'https://mtls.op.example.com/token' },
    });

    expect(discoveryOf([mtls], {}, ISSUER, config)['mtls_endpoint_aliases']).toEqual({ token_endpoint: 'https://mtls.op.example.com/token' });
  });
});
