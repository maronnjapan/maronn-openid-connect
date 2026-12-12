import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { decodeJwt } from '../../../../test-support/extensions.js';
import { CLIENT_ID, CLIENT_SECRET } from '../../../../test-support/token.js';
import { WAG_NOW, errorResponseOf, registerWagWidp, signWag, wagTokenRequest } from '../../../../test-support/wag-draft-02.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { wagDraft02Config } from '../config.js';
import { redeemAuthenticatedWagDraft02 } from './dispatch-authenticated-wag-draft-02.js';

const defaults = { ...wagDraft02Config };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(WAG_NOW * 1000);
});

afterEach(() => {
  Object.assign(wagDraft02Config, defaults);
  vi.useRealTimers();
});

describe('redeemAuthenticatedWagDraft02', () => {
  it('should leave a request of another grant to the next step', async () => {
    const { deps } = await providerDependencies();

    const response = await redeemAuthenticatedWagDraft02(deps, { grant_type: 'authorization_code' } as TokenRequestBody);

    expect(response).toBeUndefined();
  });

  // The ID-JAG (typ oauth-id-jag+jwt) uses the same grant type: id-jag answers it.
  it('should leave a jwt-bearer assertion of another typ to the feature that answers jwt-bearer', async () => {
    const { deps } = await providerDependencies();
    const assertion = await signWag(await registerWagWidp(), {}, { typ: 'oauth-id-jag+jwt' });

    const response = await redeemAuthenticatedWagDraft02(deps, wagTokenRequest(assertion));

    expect(response).toBeUndefined();
  });

  // WAG draft-02 §4 / §5: the access token names the Agent, whichever client the request authenticated as.
  it('should answer the request of an authenticated client with the access token of the Agent', async () => {
    const { deps } = await providerDependencies();
    const assertion = await signWag(await registerWagWidp());

    const response = await redeemAuthenticatedWagDraft02(
      deps,
      wagTokenRequest(assertion, { client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
    );

    const { access_token: accessToken, ...body } = response!.body as Record<string, unknown>;
    expect(response!.status).toBe(200);
    expect(body).toEqual({ token_type: 'Bearer', expires_in: 360, scope: 'tickets:read comments:write' });
    expect(decodeJwt(accessToken as string).payload).toMatchObject({
      sub: 'acme:agent/7f3d9as3',
      client_id: 'acme:agent/7f3d9as3',
    });
  });

  it('should reject an assertion that matches no registration', async () => {
    const { deps } = await providerDependencies();
    const assertion = await signWag(await registerWagWidp(), { iss: 'https://unknown.platform.example' });

    const response = await errorResponseOf(redeemAuthenticatedWagDraft02(deps, wagTokenRequest(assertion)));

    expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
  });
});
