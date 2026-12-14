import { parConfig } from '../../../config.js';
import { ParError } from '@maronn-openid-connect/experimental/par';
import { describe, expect, it } from 'vitest';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { TEST_CODE_CHALLENGE } from '../../../../../../test-support/feature-endpoints.js';
import type { ProviderConfig } from '../../../../../config.js';
import { registerClient } from '../../../../../db/memory/clients.js';
import { validatePushedRequest } from './validate-request.js';

const REDIRECT_URI = 'https://rp.example.com/callback';

async function contextWithClient(config: Partial<ProviderConfig> = {}) {
  const context = await providerDependencies({ options: { config } });
  await registerClient(context.db, {
    clientId: 'client-1',
    clientSecret: 'secret-1',
    clientType: 'confidential',
    redirectUris: [REDIRECT_URI],
  });
  return context;
}

function pushedParams(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    client_id: 'client-1',
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: 'openid',
    code_challenge: TEST_CODE_CHALLENGE,
    code_challenge_method: 'S256',
    ...overrides,
  };
}

describe('validatePushedRequest', () => {
  it('should enforce HTTPS redirect and response mode requirements before returning a request URI', async () => {
    const { deps } = await contextWithClient();
    parConfig.requireHttpsRedirectUri = true;
    parConfig.responseModes = ['jwt', 'query.jwt'];
    try {
      for (const redirect_uri of ['', 'http://localhost/cb', 'https:/example.org', 'https://a/?code=x', 'https://a/%xx']) {
        await expect(validatePushedRequest(deps, pushedParams({ redirect_uri, response_mode: 'jwt' })))
          .rejects.toMatchObject({ code: 'invalid_request' });
      }
      await expect(validatePushedRequest(deps, pushedParams())).rejects.toMatchObject({ code: 'invalid_request' });
      await expect(validatePushedRequest(deps, pushedParams({ response_mode: 'jwt' }))).resolves.toBeUndefined();
    } finally {
      parConfig.requireHttpsRedirectUri = false;
      parConfig.responseModes = undefined;
    }
  });

  // RFC 9126 §2.1: validate the request as the authorization endpoint would.
  it('should accept a request the authorization endpoint would accept', async () => {
    const { deps } = await contextWithClient();

    await expect(validatePushedRequest(deps, pushedParams())).resolves.toBeUndefined();
  });

  it('should reject a redirect_uri the client did not register with invalid_request', async () => {
    const { deps } = await contextWithClient();

    const validating = validatePushedRequest(deps, pushedParams({ redirect_uri: 'https://attacker.example.com/cb' }));

    await expect(validating).rejects.toBeInstanceOf(ParError);
    await expect(validating).rejects.toMatchObject({
      code: 'invalid_request',
      errorDescription: 'redirect_uri not registered',
      statusCode: 400,
    });
  });

  // OIDC Core 1.0 §3.1.2.2 / RFC 9126 §2.1: a request without openid is an OAuth 2.0
  // request, accepted here as the authorization endpoint accepts it.
  it('should accept a scope without openid as an OAuth 2.0 request', async () => {
    const { deps } = await contextWithClient();

    await expect(validatePushedRequest(deps, pushedParams({ scope: 'reports.read' }))).resolves.toBeUndefined();
  });

  // OIDC Core 1.0 §3.1.2.1: with requireOpenIdScope, scope MUST contain openid.
  it('should reject a scope without openid with invalid_scope when requireOpenIdScope is set', async () => {
    const { deps } = await contextWithClient({ requireOpenIdScope: true });

    await expect(validatePushedRequest(deps, pushedParams({ scope: 'profile' }))).rejects.toMatchObject({
      code: 'invalid_scope',
      errorDescription: 'scope must include openid',
    });
  });

  it('should reject a response_type other than code with unsupported_response_type', async () => {
    const { deps } = await contextWithClient();

    await expect(validatePushedRequest(deps, pushedParams({ response_type: 'token' }))).rejects.toMatchObject({
      code: 'unsupported_response_type',
    });
  });

  describe('PKCE', () => {
    // OAuth 2.1 §4.1.1: the pkce feature requires PKCE of confidential clients too.
    it('should reject a confidential client that omits PKCE with invalid_request', async () => {
      const { deps } = await contextWithClient();
      const { code_challenge: _challenge, code_challenge_method: _method, ...withoutPkce } = pushedParams();

      await expect(validatePushedRequest(deps, withoutPkce)).rejects.toMatchObject({
        code: 'invalid_request',
        errorDescription: 'Missing required parameter: code_challenge',
      });
    });

    it('should accept a confidential client that omits PKCE when allowNonPkceAuthorizationCodeFlow is on', async () => {
      const { deps } = await contextWithClient({ allowNonPkceAuthorizationCodeFlow: true });
      const { code_challenge: _challenge, code_challenge_method: _method, ...withoutPkce } = pushedParams();

      await expect(validatePushedRequest(deps, withoutPkce)).resolves.toBeUndefined();
    });
  });
});
