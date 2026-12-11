import type { ClientInfo } from '@maronn-openid-connect/core';
import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../../test-support/context';
import type { ProviderConfig } from '../../../config';
import type { AuthorizationRequestInput } from '../outcome';
import { validateAuthorizationRequestParams } from './validate-request';

const CLIENT_ID = 'rp-1';
const REDIRECT_URI = 'https://rp.example.com/callback';
const STATE = 'state-1';

const client: ClientInfo = {
  clientId: CLIENT_ID,
  clientType: 'confidential',
  redirectUris: [REDIRECT_URI],
  grantTypes: ['authorization_code'],
};

/** A client registered for every response type the provider can answer. */
const hybridClient: ClientInfo = {
  ...client,
  grantTypes: ['authorization_code', 'implicit'],
  responseTypes: ['code', 'id_token', 'id_token token', 'code id_token', 'code token', 'code id_token token'],
};

/** The parameters of an authorization code request with PKCE (RFC 7636 §4.2), with the overrides. */
function paramsWith(overrides: Record<string, string> = {}): AuthorizationRequestInput {
  return {
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'openid',
    state: STATE,
    nonce: 'nonce-1',
    code_challenge: 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU',
    code_challenge_method: 'S256',
    ...overrides,
  } as AuthorizationRequestInput;
}

/** Validate the parameters as the route does after redirect_uri was resolved. */
async function validate(params: AuthorizationRequestInput, input: { client?: ClientInfo; config?: Partial<ProviderConfig> } = {}) {
  const { deps } = await providerDependencies({ options: { config: input.config } });
  return validateAuthorizationRequestParams(deps, {
    params,
    effectiveParams: undefined,
    requestObjectClaims: undefined,
    client: input.client ?? client,
    redirectUri: REDIRECT_URI,
    state: STATE,
  });
}

describe('validateAuthorizationRequestParams', () => {
  // FAPI 2.0 Security Profile §5.3.2.1: "shall only support confidential clients".
  describe('a public client when only confidential clients are supported', () => {
    const publicClient: ClientInfo = { ...client, clientType: 'public' };
    const noneClient = { ...client, clientType: undefined, tokenEndpointAuthMethods: ['none'] } as unknown as ClientInfo;

    it.each([
      ['whose clientType is public', publicClient],
      ['registered with the token_endpoint_auth_method none', noneClient],
    ])('should reject the request of a client %s with unauthorized_client, to be returned to the client', async (_name, registered) => {
      const validating = validate(paramsWith(), { client: registered, config: { requireConfidentialClients: true } });

      await expect(validating).rejects.toMatchObject({
        error: 'unauthorized_client',
        errorDescription: 'This authorization server supports confidential clients only',
        redirectUri: REDIRECT_URI,
        state: STATE,
      });
    });

    it('should accept the request of a confidential client', async () => {
      const validated = await validate(paramsWith(), { config: { requireConfidentialClients: true } });

      expect(validated.responseType).toBe('code');
    });

    it('should accept the request of a public client while the setting is off', async () => {
      const validated = await validate(paramsWith(), { client: publicClient });

      expect(validated.responseType).toBe('code');
    });
  });

  // FAPI 2.0 Security Profile §5.3.2.1: "shall only issue sender-constrained access tokens".
  describe('a response_type that returns an access token when only sender-constrained access tokens are issued', () => {
    it.each(['id_token token', 'code token', 'code id_token token'])(
      'should reject response_type=%s with unsupported_response_type, to be returned to the client',
      async (responseType) => {
        const validating = validate(paramsWith({ response_type: responseType }), {
          client: hybridClient,
          config: { requireSenderConstrainedAccessTokens: true },
        });

        await expect(validating).rejects.toMatchObject({
          error: 'unsupported_response_type',
          redirectUri: REDIRECT_URI,
          state: STATE,
        });
      },
    );

    it.each(['code', 'id_token', 'code id_token'])('should accept response_type=%s, which returns no access token', async (responseType) => {
      const validated = await validate(paramsWith({ response_type: responseType }), {
        client: hybridClient,
        config: { requireSenderConstrainedAccessTokens: true },
      });

      expect(validated.responseType).toBe(responseType);
    });

    it('should accept response_type=code id_token token while the setting is off', async () => {
      const validated = await validate(paramsWith({ response_type: 'code id_token token' }), { client: hybridClient });

      expect(validated.responseType).toBe('code id_token token');
    });
  });
});
