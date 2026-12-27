/**
 * A browser on the screens of the provider, for the tests of the flows that
 * take several requests: it calls the pages and the routes of Next.js with the
 * dependencies of the test, keeps the cookies, follows the redirects within
 * the provider and sends the forms with the fields the pages put into them.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProviderDependencies } from '../app/_oidc-provider/dependencies';
import { authorizeRoute } from '../app/_oidc-provider/endpoints/authorize/pages';
import { consentDecisionRoute, consentPage } from '../app/_oidc-provider/endpoints/consent/pages';
import type { EndpointInput, ProviderResponse, ProviderRoute } from '../app/_oidc-provider/endpoints/handler';
import { loginPage, loginSubmitRoute } from '../app/_oidc-provider/endpoints/login/pages';
import { cibaApproveRoute, cibaRoute } from '../app/_oidc-provider/features/ciba/endpoints/ciba/pages';
import {
  deviceApproveRoute,
  deviceRoute,
} from '../app/_oidc-provider/features/device-authorization-grant/endpoints/device/pages';
import { loginGoogleRoute } from '../app/_oidc-provider/features/google-login/endpoints/login-google/pages';
import { renderPage, type PageInput, type ProviderPage } from '../app/_oidc-provider/pages/react-page';
import { edge } from '../app/_oidc-provider/provider';
import { formPost, providerRequestOf, requestTo, TEST_ISSUER } from './context';

const PAGES: readonly ProviderPage[] = [loginPage, consentPage];
const ROUTES: readonly ProviderRoute[] = [
  authorizeRoute,
  loginSubmitRoute,
  loginGoogleRoute,
  consentDecisionRoute,
  deviceRoute,
  deviceApproveRoute,
  cibaRoute,
  cibaApproveRoute,
];

/** What the browser shows: a page of the provider, or the redirect back to the client. */
export interface Shown {
  status: number;
  path: string;
  html: string;
  /** The parameters of the authorization response, once the browser is back at the client. */
  response: Record<string, string>;
}

/** Call the page or the route of a request, as the page.tsx and route.ts files of app/ do. */
async function answer(input: EndpointInput, path: string, loginMethodViews: PageInput['loginMethodViews']): Promise<ProviderResponse> {
  const page = PAGES.find((candidate) => candidate.path === path);
  if (page !== undefined) {
    const { status, screen } = await renderPage(page, { ...input, loginMethodViews, Script: () => null });
    return { status, headers: {}, cookies: [], body: renderToStaticMarkup(screen) };
  }
  const handlers = ROUTES.find((candidate) => candidate.path === path)?.handlers;
  const handler = input.request.method === 'POST' ? handlers?.POST : handlers?.GET;
  if (handler === undefined) throw new Error(`No screen answers ${input.request.method} ${path}`);
  return handler(input);
}

/** Open a browser on the provider with these dependencies. */
export function openBrowser(deps: ProviderDependencies, loginMethodViews: PageInput['loginMethodViews'] = []) {
  const cookies = new Map<string, string>();

  async function load(request: Request): Promise<Shown> {
    const path = new URL(request.url).pathname;
    request.headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
    const response = await answer({ request: providerRequestOf(request), deps, edge }, path, loginMethodViews);
    for (const cookie of response.cookies) {
      const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(cookie) ?? [];
      if (value === '') cookies.delete(name);
      else cookies.set(name, value);
    }
    const location = response.headers['Location'];
    if (location === undefined) return { status: response.status, path, html: String(response.body), response: {} };
    const target = new URL(location, TEST_ISSUER);
    if (target.origin === TEST_ISSUER) return load(requestTo(target.pathname + target.search));
    // The parameters of a code are in the query, those with a token in the fragment (OIDC Core 1.0 §3.2.2.5).
    const parameters = new URLSearchParams(target.search + target.hash.replace('#', '&'));
    return { status: response.status, path: target.origin + target.pathname, html: '', response: Object.fromEntries(parameters) };
  }

  return {
    /** Open a path of the provider. */
    open: (path: string) => load(requestTo(path)),
    /** Fill in the form of the page that has the marker, and send it. */
    submit(shown: Shown, marker: string, fields: Record<string, string>): Promise<Shown> {
      const form = [...shown.html.matchAll(/<form .*?<\/form>/gs)].map(([html]) => html).find((html) => html.includes(marker));
      if (form === undefined) throw new Error(`${shown.path} has no form with ${marker}`);
      const hidden = [...form.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)"/g)];
      return load(
        formPost(
          /action="([^"]*)"/.exec(form)?.[1] ?? '',
          { ...Object.fromEntries(hidden.map(([, name, value]) => [name, value])), ...fields },
          { 'Sec-Fetch-Site': 'same-origin' },
        ),
      );
    },
  };
}

/** The ids of the login methods whose form the page shows. */
export function formsOn({ html }: Shown): string[] {
  return [...html.matchAll(/name="login_method" value="([^"]*)"/g)].map(([, id = '']) => id);
}
