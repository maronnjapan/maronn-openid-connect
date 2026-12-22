import { describe, expect, it } from 'vitest';
import { errorPagePath, redirectToErrorPage } from './error-redirect';

describe('errorPagePath', () => {
  it('should build the path of the error page with the error, and the description when there is one', () => {
    expect([errorPagePath('invalid_request'), errorPagePath('invalid_request', 'Unknown client')]).toEqual([
      '/oidc-error?error=invalid_request',
      '/oidc-error?error=invalid_request&error_description=Unknown+client',
    ]);
  });
});

describe('redirectToErrorPage', () => {
  // OIDC Discovery 1.0 §3: the URL is built on the issuer, never on the URL of the request.
  it('should redirect with 303 to the error page on the issuer, with the cookies it is given', () => {
    const response = redirectToErrorPage('https://op.example.com', 'access_denied', 'No session', ['a=1; Path=/', 'b=2; Path=/']);

    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('https://op.example.com/oidc-error?error=access_denied&error_description=No+session');
    expect(response.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/']);
  });

  it('should set no cookie when it is given none', () => {
    const response = redirectToErrorPage('https://op.example.com', 'invalid_request');

    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
