/**
 * A browser on an app with screens of the provider, for the tests of the flows
 * that take several requests: it keeps the cookies, follows the redirects
 * within the provider and sends the forms with the fields the pages put into
 * them.
 */
import type { Hono } from 'hono';
import { formPost, requestTo, TEST_ISSUER } from './context.js';

/** Where the browser is: a page of the provider, or the redirect back to the client. */
export interface Page {
  status: number;
  path: string;
  html: string;
  /** The parameters of the authorization response, once the browser is back at the client. */
  response: Record<string, string>;
}

/** Open a browser on the app, with the cookies of a Cookie header. */
export function openBrowser(app: Hono, cookieHeader = '') {
  const cookies = new Map(
    cookieHeader
      .split('; ')
      .filter(Boolean)
      .map((pair): [string, string] => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]),
  );

  async function load(request: Request): Promise<Page> {
    request.headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    const response = await app.request(request);
    for (const cookie of response.headers.getSetCookie()) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      if (value === '') cookies.delete(name);
      else cookies.set(name, value);
    }
    const { status } = response;
    const location = response.headers.get('Location');
    if (location === null) return { status, path: new URL(request.url).pathname, html: await response.text(), response: {} };
    const target = new URL(location, TEST_ISSUER);
    if (target.origin === TEST_ISSUER) return load(requestTo(target.pathname + target.search));
    return { status, path: target.origin + target.pathname, html: '', response: Object.fromEntries(target.searchParams) };
  }

  return {
    cookies,
    /** Open a path of the provider. */
    open: (path: string): Promise<Page> => load(requestTo(path)),
    /** Fill in the form of the page that has the marker, and send it. */
    submit(page: Page, marker: string, fields: Record<string, string>): Promise<Page> {
      const form = [...page.html.matchAll(/<form .*?<\/form>/gs)].map(([html]) => html).find((html) => html.includes(marker));
      if (form === undefined) throw new Error(`${page.path} has no form with ${marker}`);
      const hidden = [...form.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)"/g)];
      const action = /action="([^"]*)"/.exec(form)?.[1] ?? '';
      return load(
        formPost(action, { ...Object.fromEntries(hidden.map(([, name, value]) => [name, value])), ...fields }, {
          Origin: TEST_ISSUER,
        }),
      );
    },
  };
}

export type Browser = ReturnType<typeof openBrowser>;

/** Send the form of a login method. */
export function signIn(browser: Browser, page: Page, method: string, fields: Record<string, string>): Promise<Page> {
  return browser.submit(page, `name="login_method" value="${method}"`, fields);
}

/** The ids of the login methods whose form the page shows. */
export function formsOn(page: Page): string[] {
  return [...page.html.matchAll(/name="login_method" value="([^"]*)"/g)].map(([, id = '']) => id);
}
