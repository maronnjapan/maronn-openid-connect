import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { cibaCookiesOf } from './request.js';

describe('cibaCookiesOf', () => {
  // The OP session and the binding of the login transaction both travel in the Cookie header.
  it('should return the Cookie header as it was sent', () => {
    const request = requestTo('/ciba/login', {
      method: 'POST',
      headers: { Cookie: 'oidc_session=session-1; oidc_ciba_login_transaction-1=secret-1' },
    });

    expect(cibaCookiesOf(request)).toEqual({ cookie: 'oidc_session=session-1; oidc_ciba_login_transaction-1=secret-1' });
  });

  it('should return a null cookie for a request without a Cookie header', () => {
    expect(cibaCookiesOf(requestTo('/ciba'))).toEqual({ cookie: null });
  });

  // page.tsx reads the form with the body parser of its router: the mapper only reads the headers.
  it('should leave the body unread', () => {
    const request = formPost('/ciba/approve', { auth_req_id: 'auth-req-1', decision: 'approve' }, { Cookie: 'oidc_session=session-1' });

    cibaCookiesOf(request);

    expect(request.bodyUsed).toBe(false);
  });
});
