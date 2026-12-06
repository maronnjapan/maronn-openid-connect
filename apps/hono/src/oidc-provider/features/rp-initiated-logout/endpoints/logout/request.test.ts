import { describe, expect, it } from 'vitest';
import { formPost, requestTo } from '../../../../../test-support/context.js';
import { endSessionParametersOf, logoutCookiesOf } from './request.js';

describe('endSessionParametersOf', () => {
  // RP-Initiated Logout 1.0 §2: GET /logout carries the parameters in the query.
  it('should return the parameters of the query as they were sent', () => {
    const request = requestTo('/logout?id_token_hint=hint-1&post_logout_redirect_uri=https%3A%2F%2Frp.example.com%2Fbye&state=xyz+1');

    expect([...endSessionParametersOf(request)]).toEqual([
      ['id_token_hint', 'hint-1'],
      ['post_logout_redirect_uri', 'https://rp.example.com/bye'],
      ['state', 'xyz 1'],
    ]);
  });

  // The step decides what a repeated or empty parameter means; the mapper keeps every value.
  it('should keep a repeated and an empty parameter', () => {
    expect(endSessionParametersOf(requestTo('/logout?state=a&state=&client_id=')).toString()).toBe('state=a&state=&client_id=');
  });

  it('should return no parameters for a URL without a query', () => {
    expect([...endSessionParametersOf(requestTo('/logout'))]).toEqual([]);
  });
});

describe('logoutCookiesOf', () => {
  it('should return the Cookie header as it was sent', () => {
    const request = requestTo('/logout', { headers: { Cookie: 'theme=dark; oidc_logout_confirm=secret-1.' } });

    expect(logoutCookiesOf(request)).toEqual({ cookie: 'theme=dark; oidc_logout_confirm=secret-1.' });
  });

  it('should return a null cookie for a request without a Cookie header', () => {
    expect(logoutCookiesOf(requestTo('/logout'))).toEqual({ cookie: null });
  });
});

describe('the mappers of the logout endpoint', () => {
  // page.tsx reads the form with the body parser of its router: the mappers only read the headers and the URL.
  it('should leave the body unread', () => {
    const request = formPost('/logout/approve', { csrf_token: 'secret-1' }, { Cookie: 'oidc_logout_confirm=secret-1.' });

    endSessionParametersOf(request);
    logoutCookiesOf(request);

    expect(request.bodyUsed).toBe(false);
  });
});
