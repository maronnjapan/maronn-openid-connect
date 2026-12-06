import { describe, expect, it } from 'vitest';
import { pendingDeviceRecord } from '../../../../../../test-support/browser-flows.js';
import { TEST_ISSUER } from '../../../../../../test-support/context.js';
import { createProviderConfig } from '../../../../../config.js';
import { respondDeviceAuthorization } from './respond.js';

function recordFor() {
  return pendingDeviceRecord({
    deviceCode: 'device-code-1',
    userCode: 'WDJBMJHT',
    userCodeDisplay: 'WDJB-MJHT',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    expiresAt: new Date('2026-01-01T00:10:00.000Z'),
    interval: 5,
  });
}

/** The dependencies the step reads: the settings of a provider with the issuer of the tests. */
const deps = { config: createProviderConfig({ issuer: TEST_ISSUER }) };

describe('respondDeviceAuthorization', () => {
  // RFC 8628 §3.2: the device authorization response.
  it('should answer 200 with the device authorization response of the issuer', () => {
    const response = respondDeviceAuthorization(deps, recordFor());

    expect([response.status, response.body]).toEqual([
      200,
      {
        device_code: 'device-code-1',
        user_code: 'WDJB-MJHT',
        verification_uri: 'https://op.example.com/device',
        verification_uri_complete: 'https://op.example.com/device?user_code=WDJB-MJHT',
        expires_in: 600,
        interval: 5,
      },
    ]);
  });

  // RFC 6749 §5.1: device_code is a credential, so the response must not be cached.
  it('should mark the response no-store', () => {
    const response = respondDeviceAuthorization(deps, recordFor());

    expect(response.headers).toEqual({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  });
});
