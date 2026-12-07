import { describe, expect, it, vi } from 'vitest';
import { dynamicClientRegistrationConfig, extendDynamicClientRegistrationConfig } from './config.js';

describe('dynamicClientRegistrationConfig', () => {
  // RFC 7591 §3.1 (SHOULD allow open registration), §3.1.1 (a server without
  // support ignores software statements) and §5 (inventory and size caps).
  it('should leave registration open, ignore software statements and cap at 100 clients and 16384-byte bodies, by default', () => {
    expect(dynamicClientRegistrationConfig).toMatchObject({
      verifyInitialAccessToken: undefined,
      verifySoftwareStatement: undefined,
      maxRegisteredClients: 100,
      maxRegistrationBodyBytes: 16384,
    });
  });

  // RFC 7591 §2: the values a client may register as generated — the methods
  // the authenticate-client steps verify (private_key_jwt of OIDC Core 1.0 §9
  // included), the grants of the code flow and the Implicit Flow, no metadata
  // beyond the standard fields.
  it('should allow the four auth methods the OP verifies, the code and implicit grants, and no custom metadata', () => {
    expect(dynamicClientRegistrationConfig).toMatchObject({
      tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none'],
      grantTypes: ['authorization_code', 'refresh_token', 'implicit'],
      jwksPurposes: ['request_object', 'private_key_jwt', 'dpop'],
      customClientMetadata: {},
    });
  });

  // D-19 / RFC 7591 §2: jwks_uri is registrable as generated.
  it('should accept jwks_uri by default', () => {
    expect(dynamicClientRegistrationConfig.acceptJwksUri).toBe(true);
  });

  // Kept on globalThis: a copy of the module loaded again (the module layers
  // of Next.js, dev-mode reloads) reads the settings the app set where it
  // starts.
  it('should give a copy of the module loaded again the same settings', async () => {
    vi.resetModules();

    const reloaded = await import('./config.js');

    expect(reloaded.dynamicClientRegistrationConfig).toBe(dynamicClientRegistrationConfig);
  });
});

describe('extendDynamicClientRegistrationConfig', () => {
  it('should return the defaults unchanged when nothing is added', () => {
    expect(extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig)).toEqual(dynamicClientRegistrationConfig);
    expect(extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, {})).toEqual(dynamicClientRegistrationConfig);
  });

  // A deployment adds what it allows beside the generated defaults, instead of repeating them.
  it('should add the given values to the lists and the table, each once', () => {
    const tenant = () => undefined;
    const config = extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, {
      tokenEndpointAuthMethods: ['private_key_jwt', 'none', 'tls_client_auth'],
      grantTypes: ['urn:ietf:params:oauth:grant-type:device_code'],
      jwksPurposes: ['dpop', 'my-purpose'],
      customClientMetadata: { tenant_id: tenant },
    });

    expect(config).toMatchObject({
      tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post', 'private_key_jwt', 'none', 'tls_client_auth'],
      grantTypes: ['authorization_code', 'refresh_token', 'implicit', 'urn:ietf:params:oauth:grant-type:device_code'],
      jwksPurposes: ['request_object', 'private_key_jwt', 'dpop', 'my-purpose'],
      customClientMetadata: { tenant_id: tenant },
    });
  });

  it('should replace the scalar settings, set the verifier functions, and keep the defaults for an undefined field', () => {
    const verifyInitialAccessToken = async () => true;
    const config = extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, {
      maxRegistrationBodyBytes: 4096,
      maxRegisteredClients: undefined,
      verifyInitialAccessToken,
    });

    expect(config).toMatchObject({ maxRegistrationBodyBytes: 4096, maxRegisteredClients: 100, verifyInitialAccessToken });
    expect(config.verifySoftwareStatement).toBeUndefined();
  });

  // UC-6: a deployment that does not want the OP to fetch registered URLs turns jwks_uri off.
  it('should replace acceptJwksUri', () => {
    const config = extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, { acceptJwksUri: false });

    expect(config.acceptJwksUri).toBe(false);
  });

  it('should replace a validator with the same name', () => {
    const replaced = () => 'replaced';
    const base = extendDynamicClientRegistrationConfig(dynamicClientRegistrationConfig, {
      customClientMetadata: { tenant_id: () => 'original' },
    });

    const config = extendDynamicClientRegistrationConfig(base, { customClientMetadata: { tenant_id: replaced } });

    expect(config.customClientMetadata).toEqual({ tenant_id: replaced });
  });

  it('should leave the defaults it was given unchanged', () => {
    const base = { ...dynamicClientRegistrationConfig, tokenEndpointAuthMethods: ['none'] };

    extendDynamicClientRegistrationConfig(base, { tokenEndpointAuthMethods: ['private_key_jwt'] });

    expect(base.tokenEndpointAuthMethods).toEqual(['none']);
  });
});
