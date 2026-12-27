import { validateVerificationBinding } from '@maronn-openid-connect/experimental/device-authorization-grant';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieValueOf, pendingDeviceRecord } from '../../../../../../test-support/browser-flows.js';
import { providerDependencies } from '../../../../../../test-support/context.js';
import { buildDeviceBindingCookie } from '../../../cookies.js';
import { InMemoryDeviceAuthorizationStore } from '../../../store.js';
import type { DeviceOutcome, DeviceUserCodeSubmission } from '../outcome.js';
import { submitDeviceUserCode } from './submit-user-code.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/** The dependencies of POST /device on a fresh device store. */
async function setUp() {
  const { deps } = await providerDependencies();
  const store = new InMemoryDeviceAuthorizationStore();
  return { deps: { ...deps, deviceAuthorizationStore: store }, store };
}

/** What the code entry form submits from a browser that sends neither Origin nor Sec-Fetch-Site. */
function submission(userCode: string, overrides: Partial<DeviceUserCodeSubmission> = {}): DeviceUserCodeSubmission {
  return { origin: null, secFetchSite: null, userCode, ...overrides };
}

describe('submitDeviceUserCode', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // RFC 8628 §5.4: another site cannot take a signed-in browser to the approval screen of a code of its own.
  it.each([
    ['another origin', { origin: 'https://evil.example.com' }],
    ['another site', { secFetchSite: 'cross-site' }],
  ])('should refuse a form posted from %s with a 403 error and bind no browser', async (_name, headers) => {
    const { deps, store } = await setUp();
    const record = pendingDeviceRecord();
    await store.save(record);

    expect(await submitDeviceUserCode(deps, submission('BCDF-GHJK', headers))).toEqual({
      kind: 'error',
      error: 'This form can only be submitted from the authorization server itself.',
      statusCode: 403,
    });
    expect(record.bindingHash).toBeNull();
  });

  // RFC 8628 §5.1: unknown, used and expired codes share one reason-free answer.
  describe('No match', () => {
    it('should answer invalid_user_code with the submitted code when no record matches', async () => {
      const { deps } = await setUp();

      expect(await submitDeviceUserCode(deps, submission('ZZZZ-ZZZZ'))).toEqual({
        kind: 'invalid_user_code',
        userCode: 'ZZZZ-ZZZZ',
      });
    });

    it('should answer invalid_user_code for a record that is no longer pending', async () => {
      const { deps, store } = await setUp();
      await store.save(pendingDeviceRecord({ status: 'approved' }));

      expect(await submitDeviceUserCode(deps, submission('BCDF-GHJK'))).toEqual({
        kind: 'invalid_user_code',
        userCode: 'BCDF-GHJK',
      });
    });

    it('should answer invalid_user_code for an expired record', async () => {
      const { deps, store } = await setUp();
      await store.save(pendingDeviceRecord({ expiresAt: new Date(NOW.getTime() - 1) }));

      expect(await submitDeviceUserCode(deps, submission('BCDF-GHJK'))).toEqual({
        kind: 'invalid_user_code',
        userCode: 'BCDF-GHJK',
      });
    });
  });

  describe('Match', () => {
    // RFC 8628 §3.3: the End-User goes on to the approval screen, which asks for the login first.
    it('should answer code_accepted with a binding cookie that validates against the record', async () => {
      const { deps, store } = await setUp();
      const record = pendingDeviceRecord();
      await store.save(record);

      const outcome = await submitDeviceUserCode(deps, submission('BCDF-GHJK'));
      const [bindingCookie = ''] = (outcome as Extract<DeviceOutcome, { kind: 'code_accepted' }>).cookies;
      const bindingSecret = cookieValueOf(bindingCookie, 'oidc_device_BCDFGHJK') ?? '';

      expect(outcome).toEqual({
        kind: 'code_accepted',
        userCode: 'BCDF-GHJK',
        cookies: [buildDeviceBindingCookie('BCDFGHJK', bindingSecret, 600)],
      });
      expect(record.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      await expect(validateVerificationBinding(record, bindingSecret)).resolves.toBeUndefined();
    });

    // RFC 8628 §6.1: case and separators are not forced on the End-User.
    it('should match a code typed in lower case with a space instead of the hyphen', async () => {
      const { deps, store } = await setUp();
      await store.save(pendingDeviceRecord());

      expect(await submitDeviceUserCode(deps, submission('bcdf ghjk'))).toMatchObject({
        kind: 'code_accepted',
        userCode: 'BCDF-GHJK',
      });
    });
  });
});
