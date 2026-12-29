import { describe, expect, it } from 'vitest';
import { logoutNotificationScreen, respond } from './screens';

const CLEARED_SESSION = 'session_id=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';

describe('respond', () => {
  // RP-Initiated Logout 1.0 §3: without front-channel logout URIs the redirect stays a 302.
  it('should redirect with 302 and the cookies when there is no front-channel logout URI', () => {
    const response = respond({
      kind: 'redirect',
      location: 'https://rp.example.com/bye?state=s1',
      cookies: [CLEARED_SESSION],
      frontchannelLogoutUris: [],
    });

    expect(response.status).toBe(302);
    expect(response.headers.Location).toBe('https://rp.example.com/bye?state=s1');
    expect(response.cookies).toEqual([CLEARED_SESSION]);
  });

  // RP-Initiated Logout 1.0 §4: the OP may show why the request is invalid, and still asks the End-User (§2).
  it('should answer the confirmation screen with the error of the request above the form', () => {
    const response = respond({
      kind: 'confirmation',
      csrfToken: 'csrf-<1>',
      cookies: ['logout_confirmation=c1'],
      error: { error: 'invalid_request', errorDescription: 'id_token_hint is not valid' },
    });
    const html = response.body!;

    expect(response.status).toBe(200);
    expect(html).toContain('<title>Error</title>');
    expect(html).toContain('<h1>Error</h1>\n  <p>invalid_request</p>\n  <p>id_token_hint is not valid</p>');
    expect(html).toContain('<p>Do you still want to log out of the OpenID Provider?</p>');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-&lt;1&gt;" />');
    expect(response.cookies).toEqual(['logout_confirmation=c1']);
  });

  it('should answer the confirmation screen without an error when the request has none', () => {
    const response = respond({ kind: 'confirmation', csrfToken: 'csrf-1', cookies: [] });
    const html = response.body!;

    expect(html).toContain('<h1>Log out</h1>');
    expect(html).not.toContain('<h1>Error</h1>');
  });

  it('should answer the logged-out screen without iframes when there is no front-channel logout URI', () => {
    const response = respond({ kind: 'completed', cookies: [CLEARED_SESSION], frontchannelLogoutUris: [] });
    const html = response.body!;

    expect(response.status).toBe(200);
    expect(html).toContain('<p>You have been logged out.</p>');
    expect(html).not.toContain('<iframe');
    expect(response.cookies).toEqual([CLEARED_SESSION]);
  });

  // OIDC Front-Channel Logout 1.0 §3 / RP-Initiated Logout 1.0 §3: a 302 would leave before the iframes load,
  // so the redirect becomes a page that opens them and goes on by script once they loaded.
  it('should answer a page that opens the front-channel logout URIs and then goes to the redirect target', () => {
    const response = respond({
      kind: 'redirect',
      location: 'https://rp.example.com/bye?state=s1',
      cookies: [CLEARED_SESSION, 'fc=1'],
      frontchannelLogoutUris: ['https://rp.example.com/frontchannel'],
    });
    const html = response.body!;

    expect(response.status).toBe(200);
    expect(response.headers.Location).toBeUndefined();
    expect(response.headers.Refresh).toBeUndefined();
    expect(response.headers['Content-Security-Policy']).toBeUndefined();
    expect(response.headers['X-Frame-Options']).toBeUndefined();
    expect(response.headers['Referrer-Policy']).toBe('no-referrer');
    expect(response.cookies).toEqual([CLEARED_SESSION, 'fc=1']);
    expect(html).toContain('<iframe hidden src="https://rp.example.com/frontchannel"></iframe>');
    expect(html).toContain("window.addEventListener('load', go);");
    expect(html).toContain('window.location.replace("https://rp.example.com/bye?state=s1")');
  });

  // OAuth 2.0 Security BCP / RFC 8252 §8.5: a statically registered post_logout_redirect_uri is never checked
  // (only POST /register checks it), and a javascript: target in the script or the link would run in the OP's origin.
  it('should answer the logged-out screen with the front-channel logout iframes for a javascript: redirect target', () => {
    const response = respond({
      kind: 'redirect',
      location: 'javascript:alert(document.domain)//?state=s1',
      cookies: [CLEARED_SESSION],
      frontchannelLogoutUris: ['https://rp.example.com/frontchannel'],
    });
    const html = response.body!;

    expect(response.status).toBe(200);
    expect(response.headers.Location).toBeUndefined();
    expect(html).toContain('<p>You have been logged out.</p>');
    expect(html).toContain('<iframe hidden src="https://rp.example.com/frontchannel"></iframe>');
    expect(html).not.toContain('location.replace');
    expect(html).not.toContain('href=');
    expect(html).not.toContain('javascript:');
    expect(response.cookies).toEqual([CLEARED_SESSION]);
  });

  it('should answer the logged-out screen with the front-channel logout iframes when there is no redirect target', () => {
    const response = respond({
      kind: 'completed',
      cookies: [CLEARED_SESSION],
      frontchannelLogoutUris: ['https://rp.example.com/frontchannel'],
    });
    const html = response.body!;

    expect(response.status).toBe(200);
    expect(html).toContain('<p>You have been logged out.</p>');
    expect(html).toContain('<iframe hidden src="https://rp.example.com/frontchannel"></iframe>');
    expect(html).not.toContain('<script');
  });
});

describe('logoutNotificationScreen', () => {
  // The URIs come from the registrations of the clients: one of them must not break the page or add markup.
  it('should escape the URIs and the redirect target as attribute values and keep the script string safe', () => {
    const response = logoutNotificationScreen(
      ['https://rp.example.com/fc?a=1&b="2"', 'https://rp2.example.com/fc'],
      'https://rp.example.com/bye?state=<s>',
      [],
    );
    const html = response.body!;

    expect(html.match(/<iframe /g)).toHaveLength(2);
    expect(html).toContain('<iframe hidden src="https://rp.example.com/fc?a=1&amp;b=&quot;2&quot;"></iframe>');
    expect(html).toContain('<noscript><p><a href="https://rp.example.com/bye?state=&lt;s&gt;">Continue</a></p></noscript>');
    expect(html).toContain('window.location.replace("https://rp.example.com/bye?state=\\u003cs\\u003e")');
  });

  // The conformance suite's browser (HtmlUnit) lowercases the URL of a meta refresh, which changes the state,
  // and its automation clicks a submit button on the pages of /logout.
  it('should go on without a meta refresh nor a submit button', () => {
    const { body } = logoutNotificationScreen(['https://rp.example.com/fc'], 'https://rp.example.com/bye', []);

    expect(body).not.toMatch(/http-equiv|type="submit"/i);
  });

  // The page can answer GET /logout?id_token_hint=..., so its URL can carry one RP's ID Token. Under a referrer
  // policy that sends the full URL cross-origin, the iframes would hand it to the other RPs, and the script to the
  // redirect target.
  it.each([
    ['with a redirect target', 'https://rp.example.com/bye?state=s1'],
    ['without a redirect target', undefined],
  ])('should answer with Referrer-Policy: no-referrer %s', (_name, redirectTo) => {
    const response = logoutNotificationScreen(['https://rp2.example.com/frontchannel'], redirectTo, [CLEARED_SESSION]);

    expect(response.status).toBe(200);
    expect(response.headers['Referrer-Policy']).toBe('no-referrer');
    expect(response.headers['Cache-Control']).toBe('no-store');
    expect(response.cookies).toEqual([CLEARED_SESSION]);
  });
});
