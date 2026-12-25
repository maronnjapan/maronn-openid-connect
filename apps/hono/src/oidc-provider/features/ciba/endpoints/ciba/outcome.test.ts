import { CibaVerificationError } from '../../errors.js';
import { createInMemoryCibaAuthenticationRequestStore } from '../../request-store.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pendingCibaRecord } from '../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../test-support/context.js';
import { totpLogin } from '../../../../../test-support/login-methods.js';
import { passwordLogin } from '../../../../endpoints/login/password-login.js';
import type { LoginPolicyInput } from '../../../../login-policy.js';
import { listPendingRequests, remainingSeconds, verificationFailure } from './outcome.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/** What the policy may read of the request of the browser. */
const REQUEST = { cookie: null };

describe('verificationFailure', () => {
  it('should turn a CibaVerificationError into an error outcome with its status', () => {
    expect(verificationFailure(new CibaVerificationError('The sign-in request could not be verified', 403))).toEqual({
      kind: 'error',
      error: 'The sign-in request could not be verified',
      statusCode: 403,
    });
  });

  it('should rethrow any other error', () => {
    const error = new Error('store is down');

    expect(() => verificationFailure(error)).toThrow(error);
  });
});

describe('remainingSeconds', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should round a partial second up', () => {
    expect(remainingSeconds(new Date(NOW.getTime() + 59_001))).toBe(60);
  });

  it('should return 0 once the time has passed', () => {
    expect(remainingSeconds(new Date(NOW.getTime() - 1_000))).toBe(0);
  });
});

describe('listPendingRequests', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // CIBA Core 1.0 §7.1: the screen shows the client, the scopes and the binding_message.
  it("should list only the subject's pending requests with a freshly rotated csrf_token each", async () => {
    const { deps } = await providerDependencies();
    const store = createInMemoryCibaAuthenticationRequestStore();
    const mine = pendingCibaRecord({ bindingMessage: 'W4SCT', csrfToken: 'old-token' });
    await store.save(mine);
    await store.save(pendingCibaRecord({ subject: 'bob' }));
    await store.save(pendingCibaRecord({ status: 'approved' }));
    await store.save(pendingCibaRecord({ expiresAt: NOW }));

    const listed = await listPendingRequests(
      { ...deps, cibaAuthenticationRequestStore: store },
      { subject: 'alice' },
      REQUEST,
    );

    expect(listed).toEqual({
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

  // A provider with a loginPolicy: the methods of the browser session decide which requests can be approved.
  describe('With a loginPolicy', () => {
    const session = {
      subject: 'alice',
      loginMethods: [{ method: 'password', amr: ['pwd'], time: 1767225600 }],
    };

    /** The list of a provider that asks for a TOTP code for the client payments. */
    async function listFor(clientIds: string[]) {
      const loginPolicy = vi.fn(({ clientId }: LoginPolicyInput) =>
        clientId === 'payments' ? { next: ['totp'] } : ({ complete: true } as const),
      );
      const { deps } = await providerDependencies({
        options: { loginMethods: [passwordLogin, totpLogin({})], loginPolicy },
      });
      const store = createInMemoryCibaAuthenticationRequestStore();
      for (const clientId of clientIds) await store.save(pendingCibaRecord({ clientId, acrValues: 'urn:example:mfa' }));
      const listed = await listPendingRequests({ ...deps, cibaAuthenticationRequestStore: store }, session, REQUEST);
      return { listed, loginPolicy };
    }

    it('should list every request when at least one of them can be approved', async () => {
      const { listed } = await listFor(['payments', 'ciba-client']);

      expect('requests' in listed && listed.requests.map(({ clientId }) => clientId)).toEqual(['payments', 'ciba-client']);
    });

    it('should answer the 403 error when none of the requests can be approved', async () => {
      const { listed } = await listFor(['payments']);

      expect(listed).toEqual({
        kind: 'error',
        error: 'Sign in from an application with every login method this provider requires, then try again.',
        statusCode: 403,
      });
    });

    it('should list nothing, and ask nothing, without a pending request', async () => {
      const { listed, loginPolicy } = await listFor([]);

      expect(listed).toEqual({ requests: [] });
      expect(loginPolicy).not.toHaveBeenCalled();
    });

    // CIBA Core 1.0 §7.1: acr_values is what the client asked for in the backchannel authentication request.
    it('should ask the policy with the methods of the session and the request of the client', async () => {
      const { loginPolicy } = await listFor(['ciba-client']);

      expect(loginPolicy.mock.calls).toEqual([
        [
          {
            subject: 'alice',
            completed: session.loginMethods,
            clientId: 'ciba-client',
            scopes: ['openid', 'profile'],
            requestedAcrValues: 'urn:example:mfa',
            request: REQUEST,
          },
        ],
      ]);
    });
  });
});
