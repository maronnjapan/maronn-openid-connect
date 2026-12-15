/** @jsxImportSource hono/jsx */
import { describe, expect, it } from 'vitest';
import { contextOf } from '../../../test-support/context.js';
import { renderView } from '../../views.js';
import { logoutViews } from './views.js';

describe('logoutViews', () => {
  describe('Default views', () => {
    // RP-Initiated Logout 1.0 §2: the End-User confirms, posting only the csrf_token back.
    it('should render the confirmation form posting the csrf_token to /logout/approve', async () => {
      const views = logoutViews(contextOf());

      const html = await renderView(<views.logoutConfirmationPage csrfToken="csrf-1" />).text();

      expect(html).toContain('<p>Do you want to log out of the OpenID Provider?</p>');
      expect(html).toContain('<form method="post" action="/logout/approve">');
      expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-1"/>');
    });

    it('should render the logged-out screen', async () => {
      const views = logoutViews(contextOf());

      const html = await renderView(<views.logoutCompletedPage />).text();

      expect(html).toContain('<h1>Logged out</h1><p>You have been logged out.</p>');
    });

    // OIDC Front-Channel Logout 1.0 §3: one hidden iframe per URI, the URI escaped as an attribute value.
    it('should render the logged-out screen with a hidden iframe per front-channel logout URI and no script', async () => {
      const views = logoutViews(contextOf());

      const html = await renderView(
        <views.logoutNotificationPage frontchannelLogoutUris={['https://rp.example.com/fc?a=1&b="2"', 'https://rp2.example.com/fc']} />,
      ).text();

      expect(html).toContain('<h1>Logged out</h1><p>You have been logged out.</p>');
      expect(html).toContain('<iframe hidden="" src="https://rp.example.com/fc?a=1&amp;b=&quot;2&quot;"></iframe>');
      expect(html).toContain('<iframe hidden="" src="https://rp2.example.com/fc"></iframe>');
      expect(html).not.toContain('<script');
    });

    // RP-Initiated Logout 1.0 §3: the browser goes to the redirect target once the iframes loaded, by script;
    // a browser without script follows the link.
    it('should render the iframes, a link without script and the script that goes to the redirect target', async () => {
      const views = logoutViews(contextOf());

      const html = await renderView(
        <views.logoutNotificationPage frontchannelLogoutUris={['https://rp.example.com/fc']} redirectTo="https://rp.example.com/bye?state=<s>" />,
      ).text();

      expect(html).toContain('<iframe hidden="" src="https://rp.example.com/fc"></iframe>');
      expect(html).toContain('<noscript><p><a href="https://rp.example.com/bye?state=&lt;s&gt;">Continue</a></p></noscript>');
      expect(html).toContain('window.location.replace("https://rp.example.com/bye?state=\\u003cs\\u003e")');
      expect(html).not.toMatch(/http-equiv|type="submit"/i);
    });
  });

  it('should use a view the app replaced and the defaults for the others', async () => {
    const views = logoutViews(contextOf(undefined, { views: { logoutCompletedPage: () => <p>bye</p> } }));

    expect(await renderView(<views.logoutCompletedPage />).text()).toBe('<p>bye</p>');
    expect(await renderView(<views.logoutConfirmationPage csrfToken="csrf-1" />).text()).toContain('<h1>Log out</h1>');
  });
});
