/** @jsxImportSource hono/jsx */
import { describe, expect, it } from 'vitest';
import { htmlOf } from '../test-support/extensions.js';
import { createViews, defaultViews, renderView, type LoginPageParams } from './views.js';

async function AsyncGreeting() {
  await Promise.resolve();
  return <p>resolved later</p>;
}

describe('renderView', () => {
  // RFC 9111 §5.2.2.5: every screen is rendered for the cookie of this browser
  // at a URL that names nothing, so no cache may store it.
  it('should answer 200 text/html with the HTML of the element, and forbid storing it', async () => {
    expect(await renderView(<p>hello</p>)).toEqual({
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' },
      cookies: [],
      body: '<p>hello</p>',
    });
  });

  it('should answer with the status of init', async () => {
    expect((await renderView(<p>locked</p>, { status: 429 })).status).toBe(429);
  });

  it('should set the headers of init over the defaults', async () => {
    const response = await renderView(<p>hello</p>, {
      headers: { 'Cache-Control': 'private, max-age=60', 'X-Frame-Options': 'DENY' },
    });

    expect(response.headers).toEqual({
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'private, max-age=60',
      'X-Frame-Options': 'DENY',
    });
  });

  it('should answer with the HTML of a view that contains an async component once it resolves', async () => {
    const response = await renderView(
      <div>
        <AsyncGreeting />
      </div>,
    );

    expect(response.body).toBe('<div><p>resolved later</p></div>');
  });

  it('should answer with the HTML of a view that is itself async', async () => {
    expect((await renderView(AsyncGreeting())).body).toBe('<p>resolved later</p>');
  });
});

describe('createViews', () => {
  it('should return the default views when nothing is overridden', () => {
    expect(createViews()).toBe(defaultViews);
  });

  it('should replace only the overridden views', () => {
    const loginPage = (params: LoginPageParams) => <p>{params.csrfToken}</p>;

    const views = createViews({ loginPage });

    expect(views.loginPage).toBe(loginPage);
    expect(views.consentPage).toBe(defaultViews.consentPage);
    expect(views.errorPage).toBe(defaultViews.errorPage);
    expect(views.formPostPage).toBe(defaultViews.formPostPage);
  });
});

describe('defaultViews', () => {
  describe('loginPage', () => {
    // OIDC Core 1.0 §3.1.2.1: login_hint is unauthenticated input that pre-fills the form.
    it('should escape login_hint in the username field', async () => {
      const html = await htmlOf(
        defaultViews.loginPage({
          transactionId: 'txn-1',
          csrfToken: 'csrf-1',
          loginHint: '"><script>alert(1)</script>',
          client: { clientId: 'client-1' },
        }),
      );

      expect(html).toContain('value="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"');
      expect(html).not.toContain('<script>');
    });

    it('should embed the csrf_token and show the failure with the attempts left', async () => {
      const html = await htmlOf(
        defaultViews.loginPage({
          transactionId: 'txn-1',
          csrfToken: 'csrf-1',
          error: 'Invalid credentials',
          remainingAttempts: 3,
          client: { clientId: 'client-1' },
        }),
      );

      expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-1"/>');
      expect(html).toContain('<p style="color: red;">Invalid credentials. Attempts remaining: 3</p>');
    });

    // OIDC Dynamic Client Registration 1.0 §2: a client without client_name is shown by its client_id.
    it('should name the client the End-User signs in to by its client_id when it has no name', async () => {
      const html = await htmlOf(
        defaultViews.loginPage({ transactionId: 'txn-1', csrfToken: 'csrf-1', client: { clientId: 'client-1' } }),
      );

      expect(html).toContain('<section class="client"><p>Sign in to continue to <strong>client-1</strong>.</p></section>');
    });

    /** What the login page shows below the client, for the methods the login step offers. */
    async function formsOf(params: Pick<LoginPageParams, 'offersPassword' | 'loginMethods'>): Promise<string> {
      const html = await htmlOf(
        defaultViews.loginPage({ transactionId: 'txn-1', csrfToken: 'csrf-1', client: { clientId: 'client-1' }, ...params }),
      );
      return html.slice(html.indexOf('</section>') + '</section>'.length, html.indexOf('</body>'));
    }

    it('should show the password form, which names its login method, when the caller does not say what is offered', async () => {
      const html = await formsOf({});

      expect(html).toContain('<input type="hidden" name="login_method" value="password"/>');
      expect(html).toContain('<input type="password" id="password" name="password" required=""/>');
      expect(html).not.toContain('<hr/>');
    });

    it('should show the other methods below the password form, each after a rule', async () => {
      const html = await formsOf({ offersPassword: true, loginMethods: [<b>passkey</b>, <b>google</b>] });

      expect(html).toContain('</form><hr/><b>passkey</b><hr/><b>google</b>');
    });

    it('should show the other methods alone when the password is not offered', async () => {
      expect(await formsOf({ offersPassword: false, loginMethods: [<b>passkey</b>, <b>google</b>] })).toBe(
        '<b>passkey</b><hr/><b>google</b>',
      );
    });

    it('should say so when no method is offered', async () => {
      expect(await formsOf({ offersPassword: false, loginMethods: [] })).toBe(
        '<p>No login method is available. Start again from the application.</p>',
      );
    });
  });

  describe('consentPage', () => {
    // OIDC Core 1.0 §3.1.2.4: the decision values the consent step accepts are approve and deny.
    it('should list the scopes and offer the approve and deny decisions', async () => {
      const html = await htmlOf(
        defaultViews.consentPage({
          transactionId: 'txn-1',
          csrfToken: 'csrf-1',
          scopes: ['openid', 'email'],
          client: { clientId: 'client-1' },
        }),
      );

      expect(html).toContain('<strong>client-1</strong>');
      expect(html).toContain('<ul><li>openid</li><li>email</li></ul>');
      expect(html).toContain('<button type="submit" name="action" value="approve">Approve</button>');
      expect(html).toContain('<button type="submit" name="action" value="deny">Deny</button>');
    });
  });

  describe('formPostPage', () => {
    // OAuth 2.0 Form Post Response Mode §2 / Appendix A: a POST form whose
    // action is the redirect URI, one hidden field per parameter, submitted by
    // script, with a button for a browser without JavaScript.
    it('should render a POST form to the action with the fields as hidden inputs and submit it', async () => {
      const html = await htmlOf(
        defaultViews.formPostPage({
          action: 'https://rp.example.com/callback?tenant=a',
          fields: { code: 'code-1', state: 'state-1', iss: 'https://op.example.com' },
        }),
      );

      expect(html).toBe(
        '<!DOCTYPE html><html><head><title>Submit This Form</title></head><body>' +
          '<form method="post" action="https://rp.example.com/callback?tenant=a">' +
          '<input type="hidden" name="code" value="code-1"/>' +
          '<input type="hidden" name="state" value="state-1"/>' +
          '<input type="hidden" name="iss" value="https://op.example.com"/>' +
          '<noscript><button type="submit">Continue</button></noscript>' +
          '</form>' +
          '<script>document.forms[0].submit();</script>' +
          '</body></html>',
      );
    });

    // state is chosen by the client and error_description may echo request input.
    it('should escape the field names and values', async () => {
      const html = await htmlOf(
        defaultViews.formPostPage({
          action: 'https://rp.example.com/callback',
          fields: { state: '"><script>alert(1)</script>' },
        }),
      );

      expect(html).toContain('<input type="hidden" name="state" value="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"/>');
      expect(html.split('<script>')).toHaveLength(2);
    });
  });
});
