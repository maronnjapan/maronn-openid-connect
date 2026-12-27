import { createInMemoryCibaAuthenticationRequestStore } from '../../../request-store.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PASSWORD_ONLY,
  pendingCibaRecord,
  SESSION_AUTH_TIME,
  signInBrowser,
} from '../../../../../../test-support/browser-flows.js';
import { providerDependencies, TEST_ISSUER } from '../../../../../../test-support/context.js';
import { totpLogin } from '../../../../../../test-support/login-methods.js';
import { passwordLogin } from '../../../../../endpoints/login/password-login.js';
import type { LoginPolicyInput } from '../../../../../login-policy.js';
import type { LoginRedirection } from '../../../../../screen-login.js';
import type { CibaOutcome } from '../outcome.js';
import { prepareCibaDevice } from './prepare-device.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/** The client whose requests need a TOTP code besides the password. */
const PAYMENTS = 'payments';

/**
 * The dependencies of GET /ciba with a fresh CIBA store holding the records,
 * a policy that asks for a TOTP code for the client payments, and the request
 * of a browser with alice's OP session of a password login.
 */
async function cibaDevice(records: Array<ReturnType<typeof pendingCibaRecord>> = []) {
  const loginPolicy = vi.fn(({ clientId, completed }: LoginPolicyInput) =>
    clientId === PAYMENTS && !completed.some(({ method }) => method === 'totp')
      ? { next: ['totp'] }
      : ({ complete: true } as const),
  );
  const { deps, stores } = await providerDependencies({
    options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy },
  });
  const session = await signInBrowser(stores, 'alice', SESSION_AUTH_TIME, PASSWORD_ONLY);
  const store = createInMemoryCibaAuthenticationRequestStore();
  for (const record of records) await store.save(record);
  return {
    deps: { ...deps, cibaAuthenticationRequestStore: store },
    stores,
    loginPolicy,
    signedIn: { request: { cookie: session.cookie } },
  };
}

/** The requests a listing shows. */
function listedBy(outcome: CibaOutcome) {
  return (outcome as Extract<CibaOutcome, { kind: 'pending_requests' }>).requests;
}

describe('prepareCibaDevice', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // CIBA Core 1.0 §7.1: the screen shows the client, the scopes and the binding_message.
  it("should list only the signed-in user's pending requests with a freshly rotated csrf_token each", async () => {
    const mine = pendingCibaRecord({ bindingMessage: 'W4SCT', csrfToken: 'old-token' });
    const { deps, signedIn } = await cibaDevice([
      mine,
      pendingCibaRecord({ subject: 'bob' }),
      pendingCibaRecord({ status: 'approved' }),
      pendingCibaRecord({ expiresAt: NOW }),
    ]);

    expect(await prepareCibaDevice(deps, signedIn)).toEqual({
      kind: 'pending_requests',
      requests: [
        {
          authReqId: mine.authReqId,
          clientId: 'ciba-client',
          scopes: ['openid', 'profile'],
          bindingMessage: 'W4SCT',
          expiresInSeconds: 120,
          csrfToken: mine.csrfToken,
        },
      ],
    });
    expect(mine.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('should round the seconds left up', async () => {
    const { deps, signedIn } = await cibaDevice([pendingCibaRecord({ expiresAt: new Date(NOW.getTime() + 59_001) })]);

    expect(listedBy(await prepareCibaDevice(deps, signedIn))).toMatchObject([{ expiresInSeconds: 60 }]);
  });

  // The client of a request is known only once the login has told whose requests to list.
  it('should ask for a login to the provider itself that comes back to the list without an OP session', async () => {
    const { deps, stores } = await cibaDevice([pendingCibaRecord()]);

    const login = (await prepareCibaDevice(deps, { request: { cookie: null } })) as LoginRedirection;

    expect(login.kind).toBe('login');
    expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
      clientId: TEST_ISSUER,
      scope: '',
      returnTo: '/ciba',
    });
  });

  describe('With a loginPolicy', () => {
    // CIBA Core 1.0 §7.1: acr_values is what the client asked for in the backchannel authentication request.
    it('should ask the policy for the provider itself, then for each request of the list', async () => {
      const { deps, loginPolicy, signedIn } = await cibaDevice([pendingCibaRecord({ acrValues: 'urn:example:mfa' })]);

      expect(await prepareCibaDevice(deps, signedIn)).toMatchObject({ kind: 'pending_requests' });
      const asked = { subject: 'alice', completed: PASSWORD_ONLY, request: signedIn.request };
      expect(loginPolicy.mock.calls).toEqual([
        [{ ...asked, clientId: TEST_ISSUER, scopes: [], requestedAcrValues: undefined }],
        [{ ...asked, clientId: 'ciba-client', scopes: ['openid', 'profile'], requestedAcrValues: 'urn:example:mfa' }],
      ]);
    });

    it('should list nothing, and ask for no method of a client, without a pending request', async () => {
      const { deps, signedIn } = await cibaDevice();

      expect(await prepareCibaDevice(deps, signedIn)).toEqual({ kind: 'pending_requests', requests: [] });
    });

    it('should ask for the method that one of the requests needs before it lists any', async () => {
      const { deps, stores, signedIn } = await cibaDevice([
        pendingCibaRecord(),
        pendingCibaRecord({ clientId: PAYMENTS, acrValues: 'urn:example:mfa' }),
      ]);

      const login = (await prepareCibaDevice(deps, signedIn)) as LoginRedirection;

      expect(login.kind).toBe('login');
      expect(await stores.transactionStore.get('auth_txn:' + login.transactionId)).toMatchObject({
        clientId: PAYMENTS,
        scope: 'openid profile',
        acrValues: 'urn:example:mfa',
        returnTo: '/ciba',
        loginProgress: { subject: 'alice', completed: PASSWORD_ONLY, next: ['totp'] },
      });
    });
  });
});
