import {
  DeviceAuthorizationError,
  DeviceVerificationError,
} from '@maronn-openid-connect/experimental/device-authorization-grant';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pendingDeviceRecord } from '../../../../../test-support/browser-flows.js';
import {
  deviceApprovalLoginOf,
  deviceApprovalPathOf,
  remainingTtlSeconds,
  verificationFailure,
} from './outcome.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

describe('deviceApprovalPathOf', () => {
  it('should name the approval screen of the user_code', () => {
    expect(deviceApprovalPathOf('BCDF-GHJK')).toBe('/device/approve?user_code=BCDF-GHJK');
  });

  it('should encode the user_code for the query', () => {
    expect(deviceApprovalPathOf('A&B C')).toBe('/device/approve?user_code=A%26B+C');
  });
});

describe('deviceApprovalLoginOf', () => {
  // RFC 8628 §3.1: a device authorization request has no acr_values.
  it('should ask the login for the client and the scopes of the device, and come back to its approval screen', () => {
    expect(deviceApprovalLoginOf(pendingDeviceRecord())).toEqual({
      clientId: 'device-client',
      scope: ['openid', 'profile'],
      returnTo: '/device/approve?user_code=BCDF-GHJK',
    });
  });
});

describe('remainingTtlSeconds', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Rounded up so the binding cookie never expires before the record it binds.
  it('should round a partial second up', () => {
    const record = pendingDeviceRecord({ expiresAt: new Date(NOW.getTime() + 1_001) });

    expect(remainingTtlSeconds(record)).toBe(2);
  });

  it('should return 0 for a record that has already expired', () => {
    const record = pendingDeviceRecord({ expiresAt: new Date(NOW.getTime() - 5_000) });

    expect(remainingTtlSeconds(record)).toBe(0);
  });
});

describe('verificationFailure', () => {
  it('should turn a DeviceVerificationError into an error outcome with its status', () => {
    expect(verificationFailure(new DeviceVerificationError('Device verification binding is missing', 403))).toEqual({
      kind: 'error',
      error: 'Device verification binding is missing',
      statusCode: 403,
    });
  });

  it('should turn a DeviceAuthorizationError into a 400 error outcome with its description', () => {
    expect(
      verificationFailure(new DeviceAuthorizationError('invalid_grant', 'The code is invalid or has expired')),
    ).toEqual({ kind: 'error', error: 'The code is invalid or has expired', statusCode: 400 });
  });

  it('should rethrow any other error', () => {
    const error = new Error('store is down');

    expect(() => verificationFailure(error)).toThrow(error);
  });
});
