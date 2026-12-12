import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { providerDependencies } from '../../../../test-support/context.js';
import { decodeJwt } from '../../../../test-support/extensions.js';
import { CLIENT_ID, CLIENT_SECRET, basicAuthorization } from '../../../../test-support/token.js';
import { WAG_NOW, errorResponseOf, registerWagWidp, signWag, wagTokenRequest } from '../../../../test-support/wag-draft-02.js';
import type { TokenRequestBody } from '../../../endpoints/token/response.js';
import { wagDraft02Config } from '../config.js';
import { redeemWagDraft02 } from './dispatch-wag-draft-02.js';

const defaults = { ...wagDraft02Config };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(WAG_NOW * 1000);
});

afterEach(() => {
  Object.assign(wagDraft02Config, defaults);
  vi.useRealTimers();
});

describe('redeemWagDraft02', () => {
  describe('Routing', () => {
    it('should leave a request of another grant to the next step', async () => {
      const { deps } = await providerDependencies();

      const response = await redeemWagDraft02(deps, { grant_type: 'authorization_code' } as TokenRequestBody, '');

      expect(response).toBeUndefined();
    });
  });

  describe('Client authentication', () => {
    // WAG draft-02 §5: the Agent MAY make the token request without client authentication.
    it('should answer a request without client authentication with the access token of the Agent', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemWagDraft02(deps, wagTokenRequest(assertion), '');

      const accessToken = (response!.body as { access_token: string }).access_token;
      expect(response!.status).toBe(200);
      expect(decodeJwt(accessToken).payload).toMatchObject({ sub: 'acme:agent/7f3d9as3', client_id: 'acme:agent/7f3d9as3' });
    });

    // WAG draft-02 §5: no meaning is attached to client_id, and no client registration per Agent is required.
    it('should ignore a client_id that is not registered', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemWagDraft02(deps, wagTokenRequest(assertion, { client_id: 'not-registered' }), '');

      const accessToken = (response!.body as { access_token: string }).access_token;
      expect(decodeJwt(accessToken).payload['client_id']).toBe('acme:agent/7f3d9as3');
    });

    it('should reject an assertion that matches no registration without asking for a client', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp(), { iss: 'https://unknown.platform.example' });

      const response = await errorResponseOf(redeemWagDraft02(deps, wagTokenRequest(assertion), ''));

      expect(response).toMatchObject({ status: 400, body: { error: 'invalid_grant' } });
    });

    // RFC 7523 §3.1: client credentials that are present MUST be validated. The client authentication step does it.
    it('should leave a request with a Basic Authorization header to client authentication', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemWagDraft02(deps, wagTokenRequest(assertion), basicAuthorization(CLIENT_ID, CLIENT_SECRET));

      expect(response).toBeUndefined();
    });

    it('should leave a request with a client_secret to client authentication', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemWagDraft02(
        deps,
        wagTokenRequest(assertion, { client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
        '',
      );

      expect(response).toBeUndefined();
    });

    it('should leave a request with a client_assertion to client authentication', async () => {
      const { deps } = await providerDependencies();
      const assertion = await signWag(await registerWagWidp());

      const response = await redeemWagDraft02(
        deps,
        wagTokenRequest(assertion, {
          client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
          client_assertion: 'a.b.c',
        }),
        '',
      );

      expect(response).toBeUndefined();
    });
  });
});
