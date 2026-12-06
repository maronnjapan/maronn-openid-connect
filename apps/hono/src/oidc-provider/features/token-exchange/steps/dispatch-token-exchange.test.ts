import type { AccessTokenInfo, TokenClientInfo } from '@maronn-openid-connect/core';
import { TOKEN_EXCHANGE_GRANT_TYPE, TOKEN_TYPE_ACCESS_TOKEN } from '@maronn-openid-connect/experimental/token-exchange';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies, TEST_ISSUER } from '../../../../test-support/context.js';
import { decodeJwt } from '../../../../test-support/extensions.js';
import { TokenEndpointError, type TokenRequestBody } from '../../../endpoints/token/response.js';
import type { TokenBinding } from '../../../token-binding.js';
import { tokenExchangeConfig } from '../config.js';
import { exchangeToken } from './dispatch-token-exchange.js';

/** 2026-01-01T00:00:00Z: every test runs on this clock. */
const NOW = Date.UTC(2026, 0, 1) / 1000;
const USERINFO = `${TEST_ISSUER}/userinfo`;
const defaults = { ...tokenExchangeConfig };

/** The JWK Thumbprint (RFC 7638) of a DPoP key the exchanged token is bound to. */
const JKT = 'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs';

/** The binding the dpop extension hands the step for a DPoP proof of that key (RFC 9449 §5). */
const BINDING: TokenBinding = { cnf: { jkt: JKT }, tokenType: 'DPoP', refreshTokenCnf: { jkt: JKT } };

/** The client that asks for the exchange: a confidential client registered for the grant. */
const client: TokenClientInfo = {
  clientId: 'service-1',
  grantTypes: [TOKEN_EXCHANGE_GRANT_TYPE],
  tokenEndpointAuthMethods: ['client_secret_basic'],
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW * 1000);
});

afterEach(() => {
  Object.assign(tokenExchangeConfig, defaults);
  vi.useRealTimers();
});

/** An access token this OP issued to rp-1, valid for two hours. */
function subjectToken(overrides: Partial<AccessTokenInfo> = {}): AccessTokenInfo {
  return {
    sub: 'alice',
    scope: ['openid', 'profile', 'email'],
    clientId: 'rp-1',
    expiresAt: NOW + 7200,
    grantId: 'grant-1',
    audience: [USERINFO],
    ...overrides,
  };
}

function exchangeRequest(fields: Record<string, string> = {}): TokenRequestBody {
  return {
    grant_type: TOKEN_EXCHANGE_GRANT_TYPE,
    subject_token: 'subject-at',
    subject_token_type: TOKEN_TYPE_ACCESS_TOKEN,
    ...fields,
  } as TokenRequestBody;
}

/** The TokenEndpointError the step fails with. */
async function failureOf(promise: Promise<unknown>): Promise<TokenEndpointError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return error as TokenEndpointError;
}

describe('exchangeToken', () => {
  it('should leave a request of another grant to the next step', async () => {
    const { deps } = await providerDependencies();

    expect(await exchangeToken(deps, { grant_type: 'authorization_code' } as TokenRequestBody, client)).toBeUndefined();
  });

  // RFC 8693 §2.2.1 / §1.1: the exchanged token acts as the same subject, bound to the requesting client.
  it('should exchange an access token for a new one of the same subject and grant, bound to the requesting client', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());

    const response = await exchangeToken(deps, exchangeRequest(), client);

    const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
    const record = await stores.accessTokenStore.get(accessToken as string);
    expect(response!.status).toBe(200);
    expect(response!.headers?.['Cache-Control']).toBe('no-store');
    expect(body).toEqual({
      issued_token_type: TOKEN_TYPE_ACCESS_TOKEN,
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid profile email',
    });
    expect(record).toEqual({
      sub: 'alice',
      clientId: 'service-1',
      scope: ['openid', 'profile', 'email'],
      expiresAt: NOW + 3600,
      grantId: 'grant-1',
      iat: NOW,
      nbf: NOW,
      audience: [USERINFO],
      issuer: TEST_ISSUER,
      jti: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
    });
    expect(decodeJwt(accessToken as string).payload).toMatchObject({
      sub: 'alice',
      client_id: 'service-1',
      jti: record!.jti,
    });
  });

  // RFC 9449 §5 / §6.1: a binding of the dpop extension puts its cnf into the exchanged access token
  // and its record, and answers its token_type.
  it('should bind the exchanged access token to the key of the binding', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());

    const response = await exchangeToken(deps, exchangeRequest(), client, BINDING);

    const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
    const record = await stores.accessTokenStore.get(accessToken as string);
    expect(response!.status).toBe(200);
    expect(body).toEqual({
      issued_token_type: TOKEN_TYPE_ACCESS_TOKEN,
      token_type: 'DPoP',
      expires_in: 3600,
      scope: 'openid profile email',
    });
    expect(record).toEqual({
      sub: 'alice',
      clientId: 'service-1',
      scope: ['openid', 'profile', 'email'],
      expiresAt: NOW + 3600,
      grantId: 'grant-1',
      iat: NOW,
      nbf: NOW,
      audience: [USERINFO],
      issuer: TEST_ISSUER,
      jti: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/),
      cnf: { jkt: JKT },
      tokenType: 'DPoP',
    });
    expect(decodeJwt(accessToken as string).payload).toMatchObject({
      sub: 'alice',
      client_id: 'service-1',
      jti: record!.jti,
      cnf: { jkt: JKT },
    });
  });

  // The token_type of the binding replaces the Bearer of the exchange response, so the members keep their order.
  it('should answer the members of the exchange response in the order of a Bearer response', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());

    const bearer = await exchangeToken(deps, exchangeRequest(), client);
    const bound = await exchangeToken(deps, exchangeRequest(), client, BINDING);

    const bearerMembers = Object.keys(bearer!.body as object);
    expect(bearerMembers).toEqual(['access_token', 'issued_token_type', 'token_type', 'expires_in', 'scope']);
    expect(Object.keys(bound!.body as object)).toEqual(bearerMembers);
  });

  // RFC 8693 §2.1: a narrower scope and a lifetime no longer than the subject token's.
  it('should narrow the scope to the request and cap the lifetime at what the subject token has left', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken({ expiresAt: NOW + 120 }));

    const response = await exchangeToken(deps, exchangeRequest({ scope: 'openid' }), client);

    expect(response!.body).toMatchObject({ expires_in: 120, scope: 'openid' });
  });

  it('should reject an audience while allowedTargets is empty with invalid_target', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());

    const error = await failureOf(exchangeToken(deps, exchangeRequest({ audience: 'https://api.example.com' }), client));
    expect(error).toBeInstanceOf(TokenEndpointError);

    expect(error.response).toEqual({
      status: 400,
      body: { error: 'invalid_target', error_description: 'The requested target is not allowed for token exchange' },
    });
  });

  it('should issue the token for an audience listed in allowedTargets, the UserInfo endpoint kept first', async () => {
    tokenExchangeConfig.allowedTargets = ['https://api.example.com'];
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());

    const response = await exchangeToken(deps, exchangeRequest({ audience: 'https://api.example.com' }), client);

    const { access_token: accessToken } = response!.body as { access_token: string };
    expect((await stores.accessTokenStore.get(accessToken))!.audience).toEqual([USERINFO, 'https://api.example.com']);
  });

  // RFC 8693 §4.1: a delegation records the actor in the act claim.
  it('should record the subject of the actor_token as the act claim of a delegation', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());
    await stores.accessTokenStore.set('actor-at', subjectToken({ sub: 'agent-1', clientId: 'service-1' }));

    const response = await exchangeToken(deps,
      exchangeRequest({ actor_token: 'actor-at', actor_token_type: TOKEN_TYPE_ACCESS_TOKEN }),
      client,
    );

    const { access_token: accessToken } = response!.body as { access_token: string };
    expect(await stores.accessTokenStore.get(accessToken)).toMatchObject({ sub: 'alice', act: { sub: 'agent-1' } });
    expect(decodeJwt(accessToken).payload).toMatchObject({ sub: 'alice', act: { sub: 'agent-1' } });
  });

  // RFC 8693 §2.2.2: an unknown or expired subject_token is invalid_request, without telling which.
  it('should reject a subject_token this OP does not know with invalid_request', async () => {
    const { deps } = await providerDependencies();

    const error = await failureOf(exchangeToken(deps, exchangeRequest(), client));
    expect(error).toBeInstanceOf(TokenEndpointError);

    expect(error.response).toEqual({
      status: 400,
      body: { error: 'invalid_request', error_description: 'The provided subject_token is not valid' },
    });
  });

  it('should reject a public client with unauthorized_client', async () => {
    const { deps, stores } = await providerDependencies();
    await stores.accessTokenStore.set('subject-at', subjectToken());

    const error = await failureOf(exchangeToken(deps, exchangeRequest(), { ...client, tokenEndpointAuthMethods: ['none'] }));
    expect(error).toBeInstanceOf(TokenEndpointError);

    expect(error.response).toEqual({
      status: 400,
      body: {
        error: 'unauthorized_client',
        error_description: 'Public clients are not allowed to use the token-exchange grant type',
      },
    });
  });
});
