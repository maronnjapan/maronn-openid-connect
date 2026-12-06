import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { deviceCookiesOf } from './request.js';

describe('deviceCookiesOf', () => {
  // RFC 8628 §3.3: the OP session and the user_code binding both travel in the Cookie header.
  it('should return the Cookie header as it was sent', () => {
    const request = requestTo('/device/approve', {
      method: 'POST',
      headers: { Cookie: 'oidc_session=session-1; oidc_device_BCDFGHJK=secret-1' },
    });

    expect(deviceCookiesOf(request)).toEqual({ cookie: 'oidc_session=session-1; oidc_device_BCDFGHJK=secret-1' });
  });

  it('should return a null cookie for a request without a Cookie header', () => {
    expect(deviceCookiesOf(requestTo('/device', { method: 'POST' }))).toEqual({ cookie: null });
  });

  // page.tsx reads the form with the body parser of its router: the mapper only reads the headers.
  it('should leave the body unread', () => {
    const request = formPost('/device/login', { user_code: 'BCDF-GHJK' }, { Cookie: 'oidc_device_BCDFGHJK=secret-1' });

    deviceCookiesOf(request);

    expect(request.bodyUsed).toBe(false);
  });
});
