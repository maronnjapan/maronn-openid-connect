import { TokenError } from '@maronn-openid-connect/core';
import { WAG_DRAFT_02_GRANT_TYPE } from '@maronn-openid-connect/experimental/wag-draft-02';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_ISSUER } from '../../../../test-support/context.js';
import { dpopKey, dpopProof } from '../../../../test-support/dpop.js';
import { rs256Key, staticKeyProvider } from '../../../../test-support/keys.js';
import { RFC9440_CERTIFICATE, RFC9440_CERTIFICATE_THUMBPRINT, clientCertHeader } from '../../../../test-support/mtls.js';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  NOW,
  REDIRECT_URI,
  basicAuthorization,
  confidentialClient,
  decodeJwt,
  storedAuthorizationCode,
} from '../../../../test-support/token.js';
import { WAG_RESOURCE, registerWagWidp, signWag } from '../../../../test-support/wag-draft-02.js';
import { createApp } from '../../../app.js';
import type { ClientRegistration, ProviderConfig } from '../../../config.js';
import { createClientKeyResolver, createClientResolver, registerClient } from '../../../db/memory/clients.js';
import { createEmptyDatabase } from '../../../db/memory/database.js';
import { createProviderStores } from '../../../db/memory/stores.js';
import { wagDraft02Config } from '../../../features/wag-draft-02/config.js';
import { requireSenderConstraint } from './require-sender-constraint.js';

const TOKEN_ENDPOINT = `${TEST_ISSUER}/token`;
// RFC 7636 §4.1 / §4.2: a 46-character verifier and its S256 challenge.
const CODE_VERIFIER = 'verifier-0123456789-abcdefghijklmnopqrstuvwxyz';
const CODE_CHALLENGE = 'P2z9-HISyfGmQCy3zRro9mnHlNQpSqpAR_U0x5EiBdU';
const UNBOUND = {
  error: 'invalid_request',
  error_description:
    'This authorization server issues only sender-constrained access tokens: send a DPoP proof or use a client certificate',
};
/** What the blocks of the wag-draft-02 feature answer: their access token is always a Bearer token. */
const WAG_REFUSED = {
  error: 'invalid_request',
  error_description:
    'An administrator of the authorization server must act: this authorization server issues only sender-constrained access tokens, and the access token of a Workload Authorization Grant is a Bearer token',
};
const wagDefaults = { ...wagDraft02Config };

interface TokenBody {
  access_token: string;
  token_type: string;
  error?: string;
  error_description?: string;
}

/** The provider on an in-memory database, with the confidential client-1 registered and code-1 stored for it. */
async function provider(config: Partial<ProviderConfig> = {}, client: Partial<ClientRegistration> = {}) {
  const db = createEmptyDatabase();
  const stores = createProviderStores(db);
  await registerClient(db, confidentialClient({ grantTypes: ['authorization_code', 'refresh_token', 'client_credentials'], ...client }));
  await stores.authCodeStore.set('code-1', storedAuthorizationCode({ codeChallenge: CODE_CHALLENGE, codeChallengeMethod: 'S256' }));
  const app = createApp({
    signingKeyProvider: staticKeyProvider(await rs256Key()),
    storage: stores,
    clientResolver: createClientResolver(db),
    clientKeyResolver: createClientKeyResolver(db),
    config: { issuer: TEST_ISSUER, ...config },
  });
  const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
    app.request(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: basicAuthorization(CLIENT_ID, CLIENT_SECRET),
        ...headers,
      },
      body: new URLSearchParams(fields).toString(),
    });
  /** The same request without client credentials. */
  const postWithoutClient = (fields: Record<string, string>) =>
    app.request(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });
  const exchangeCode = (headers: Record<string, string> = {}) =>
    post({ grant_type: 'authorization_code', code: 'code-1', redirect_uri: REDIRECT_URI, code_verifier: CODE_VERIFIER }, headers);
  return { stores, post, postWithoutClient, exchangeCode };
}

/** Register a Workload Identity Provider and return the token request of a Workload Authorization Grant it issued. */
async function wagRequest(): Promise<Record<string, string>> {
  const assertion = await signWag(await registerWagWidp());
  return { grant_type: WAG_DRAFT_02_GRANT_TYPE, assertion, resource: WAG_RESOURCE };
}

/** The status and the JSON body of a response. */
async function answerOf(response: Response): Promise<[number, TokenBody]> {
  return [response.status, (await response.json()) as TokenBody];
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  Object.assign(wagDraft02Config, wagDefaults);
  vi.useRealTimers();
});

describe('requireSenderConstraint', () => {
  // FAPI 2.0 Security Profile §5.3.2.1: "shall only issue sender-constrained access tokens".
  describe('when only sender-constrained access tokens are issued', () => {
    const REQUIRED = { requireSenderConstrainedAccessTokens: true };

    it('should reject a token request that binds its tokens to nothing as invalid_request, and leave the code unused', async () => {
      const { stores, exchangeCode } = await provider(REQUIRED);

      const response = await exchangeCode();

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await answerOf(response)).toEqual([400, UNBOUND]);
      expect((await stores.authCodeStore.get('code-1'))?.used).toBe(false);
    });

    // The block runs before every grant: a grant a feature answers is rejected too.
    it('should reject an unbound request of the client_credentials grant', async () => {
      const { post } = await provider(REQUIRED);

      expect(await answerOf(await post({ grant_type: 'client_credentials' }))).toEqual([400, UNBOUND]);
    });

    it('should issue a DPoP-bound access token to a request with a DPoP proof', async () => {
      const key = await dpopKey();
      const { exchangeCode } = await provider(REQUIRED);

      const [status, body] = await answerOf(await exchangeCode({ DPoP: await dpopProof(key, { htm: 'POST', htu: TOKEN_ENDPOINT }) }));

      expect([status, body.token_type]).toEqual([200, 'DPoP']);
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ jkt: key.jkt });
    });

    it('should issue a certificate-bound access token to a client registered for certificate-bound access tokens', async () => {
      const { exchangeCode } = await provider(REQUIRED, { tlsClientCertificateBoundAccessTokens: true });

      const [status, body] = await answerOf(await exchangeCode({ 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }));

      expect(status).toBe(200);
      expect(decodeJwt(body.access_token).payload['cnf']).toEqual({ 'x5t#S256': RFC9440_CERTIFICATE_THUMBPRINT });
    });

    // A certificate binds the tokens only of a client registered for it.
    it('should reject a request with a certificate from a client that did not register certificate-bound access tokens', async () => {
      const { exchangeCode } = await provider(REQUIRED);

      expect(await answerOf(await exchangeCode({ 'Client-Cert': clientCertHeader(RFC9440_CERTIFICATE) }))).toEqual([400, UNBOUND]);
    });

    // The client is authenticated first.
    it('should answer a failed client authentication before the missing binding', async () => {
      const { exchangeCode } = await provider(REQUIRED);

      const [status, body] = await answerOf(await exchangeCode({ Authorization: basicAuthorization(CLIENT_ID, 'wrong-secret') }));

      expect([status, body.error]).toEqual([401, 'invalid_client']);
    });

    // The blocks of the wag-draft-02 feature answer before this step, with an access token that is always a
    // Bearer token: they read the same setting and refuse the grant (features/wag-draft-02/redemption.ts).
    it('should reject a Workload Authorization Grant sent without client authentication', async () => {
      const { postWithoutClient } = await provider(REQUIRED);

      const response = await postWithoutClient(await wagRequest());

      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(await answerOf(response)).toEqual([400, WAG_REFUSED]);
    });

    it('should reject a Workload Authorization Grant sent with valid client credentials', async () => {
      const { post } = await provider(REQUIRED);

      expect(await answerOf(await post(await wagRequest()))).toEqual([400, WAG_REFUSED]);
    });

    it('should reject a Workload Authorization Grant sent with a DPoP proof, which binds nothing of it', async () => {
      const { post } = await provider(REQUIRED);
      const proof = await dpopProof(await dpopKey(), { htm: 'POST', htu: TOKEN_ENDPOINT });

      expect(await answerOf(await post(await wagRequest(), { DPoP: proof }))).toEqual([400, WAG_REFUSED]);
    });
  });

  it('should issue an unbound Bearer token while the setting is off', async () => {
    const { exchangeCode } = await provider();

    const [status, body] = await answerOf(await exchangeCode());

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
    expect(decodeJwt(body.access_token).payload).not.toHaveProperty('cnf');
  });

  it('should redeem a Workload Authorization Grant for a Bearer token while the setting is off', async () => {
    const { postWithoutClient } = await provider();

    const [status, body] = await answerOf(await postWithoutClient(await wagRequest()));

    expect([status, body.token_type]).toEqual([200, 'Bearer']);
  });

  describe('called by itself', () => {
    const binding = { cnf: { jkt: 'jkt-1' }, tokenType: 'DPoP' };

    it('should throw invalid_request without a binding when the setting is on', () => {
      let thrown: unknown;
      try {
        requireSenderConstraint({ config: { requireSenderConstrainedAccessTokens: true } as ProviderConfig }, undefined);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(TokenError);
      expect(thrown).toMatchObject({ error: 'invalid_request' });
    });

    it.each([
      ['a binding and the setting on', true, binding],
      ['a binding and the setting off', false, binding],
      ['no binding and the setting off', false, undefined],
    ])('should return the binding it was given for %s', (_name, required, tokenBinding) => {
      const deps = { config: { requireSenderConstrainedAccessTokens: required } as ProviderConfig };

      expect(requireSenderConstraint(deps, tokenBinding)).toBe(tokenBinding);
    });
  });
});
