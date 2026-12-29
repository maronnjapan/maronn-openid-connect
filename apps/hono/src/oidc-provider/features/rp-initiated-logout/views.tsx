/** @jsxImportSource hono/jsx */
import { raw } from 'hono/html';
import type { JSX } from 'hono/jsx/jsx-runtime';
import {
  Layout,
  type Views,
} from '../../views.js';
import type { LogoutRequestError } from './decision.js';
import { postLogoutRedirectScript } from './redirect-script.js';

export interface LogoutConfirmationPageParams {
  csrfToken: string;
  error?: LogoutRequestError;
}

export interface LogoutCompletedPageParams {}

export interface LogoutNotificationPageParams {
  frontchannelLogoutUris: readonly string[];
  redirectTo?: string;
}

declare module '../../views.js' {
  interface Views {
    logoutConfirmationPage?(params: LogoutConfirmationPageParams): ViewResult;
    logoutCompletedPage?(params: LogoutCompletedPageParams): ViewResult;
    logoutNotificationPage?(params: LogoutNotificationPageParams): ViewResult;
  }
}

function defaultLogoutConfirmationPage(params: LogoutConfirmationPageParams): JSX.Element {
  const form = (
    <form method="post" action="/logout/approve">
      <input type="hidden" name="csrf_token" value={params.csrfToken} />
      <button type="submit">Log out</button>
    </form>
  );
  if (params.error === undefined) {
    return (
      <Layout title="Log out">
        <h1>Log out</h1>
        <p>Do you want to log out of the OpenID Provider?</p>
        <p>If you did not request this, close this page.</p>
        {form}
      </Layout>
    );
  }
  return (
    <Layout title="Error">
      <h1>Error</h1>
      <p>{params.error.error}</p>
      <p>{params.error.errorDescription}</p>
      <h2>Log out</h2>
      <p>Do you still want to log out of the OpenID Provider?</p>
      <p>If you did not request this, close this page.</p>
      {form}
    </Layout>
  );
}

function defaultLogoutCompletedPage(_params: LogoutCompletedPageParams): JSX.Element {
  return (
    <Layout title="Logged out">
      <h1>Logged out</h1>
      <p>You have been logged out.</p>
      <p>You can close this page.</p>
    </Layout>
  );
}

function defaultLogoutNotificationPage(params: LogoutNotificationPageParams): JSX.Element {
  const iframes = params.frontchannelLogoutUris.map((uri) => <iframe hidden src={uri}></iframe>);
  if (params.redirectTo === undefined) {
    return (
      <Layout title="Logged out">
        <h1>Logged out</h1>
        <p>You have been logged out.</p>
        <p>You can close this page.</p>
        {iframes}
      </Layout>
    );
  }
  return (
    <Layout title="Logging out">
      <h1>Logging out</h1>
      {iframes}
      <noscript>
        <p><a href={params.redirectTo}>Continue</a></p>
      </noscript>
      {raw(postLogoutRedirectScript(params.redirectTo))}
    </Layout>
  );
}

export function logoutViews(
  views: Partial<Views>,
): Required<Pick<Views, 'logoutConfirmationPage' | 'logoutCompletedPage' | 'logoutNotificationPage'>> {
  return {
    logoutConfirmationPage: views.logoutConfirmationPage ?? defaultLogoutConfirmationPage,
    logoutCompletedPage: views.logoutCompletedPage ?? defaultLogoutCompletedPage,
    logoutNotificationPage: views.logoutNotificationPage ?? defaultLogoutNotificationPage,
  };
}
