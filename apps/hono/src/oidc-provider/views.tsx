/** @jsxImportSource hono/jsx */
import type { Child } from 'hono/jsx';
import type { JSX } from 'hono/jsx/jsx-runtime';
import { raw } from 'hono/html';
import { buildTransactionPath } from './core/index.js';
import type { ClientDisplay } from './client-display.js';
import { LoginMethodForm } from './endpoints/login/login-method-form.js';
import { PASSWORD_LOGIN_ID } from './endpoints/login/password-login.js';
import type { ProviderResponse } from './http.js';

export interface LoginPageParams {
  transactionId: string;
  csrfToken: string;
  error?: string;
  remainingAttempts?: number;
  loginHint?: string;
  client: ClientDisplay;
  offersPassword?: boolean;
  loginMethods?: ViewResult[];
}

export interface ConsentPageParams {
  transactionId: string;
  csrfToken: string;
  scopes: string[];
  client: ClientDisplay;
}

export interface FormPostPageParams {
  action: string;
  fields: Record<string, string>;
}

export interface ErrorPageParams {
  error: string;
  errorDescription?: string;
  statusCode: number;
}

export type ViewResult = JSX.Element;

export interface Views {
  loginPage(params: LoginPageParams): ViewResult;
  consentPage(params: ConsentPageParams): ViewResult;
  errorPage(params: ErrorPageParams): ViewResult;
  formPostPage(params: FormPostPageParams): ViewResult;
}

export interface RenderViewInit {
  status?: number;
  headers?: Readonly<Record<string, string>>;
}

export async function renderView(view: ViewResult, init?: RenderViewInit): Promise<ProviderResponse> {
  // [^views.1]
  const element = (await view) as { toString(): string | Promise<string> };
  return {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store', ...init?.headers },
    cookies: [],
    body: String(await element.toString()),
  };
}

export function Layout(props: { title: string; children?: Child }): JSX.Element {
  return (
    <>
      {raw('<!DOCTYPE html>')}
      <html>
        <head>
          <title>{props.title}</title>
        </head>
        <body>{props.children}</body>
      </html>
    </>
  );
}

export function FormError(props: { error?: string; remainingAttempts?: number }): JSX.Element | null {
  if (!props.error) return null;
  return (
    <p style="color: red;">
      {props.error}
      {props.remainingAttempts !== undefined ? <>. Attempts remaining: {props.remainingAttempts}</> : null}
    </p>
  );
}

export function CredentialFields(props: { username?: string }): JSX.Element {
  return (
    <>
      <div>
        <label for="username">Username:</label>
        <input type="text" id="username" name="username" value={props.username} required />
      </div>
      <div>
        <label for="password">Password:</label>
        <input type="password" id="password" name="password" required />
      </div>
    </>
  );
}

export function ScopeList(props: { scopes: string[] }): JSX.Element {
  return (
    <ul>
      {props.scopes.map((scope) => (
        <li>{scope}</li>
      ))}
    </ul>
  );
}

export function ClientSummary(props: { client: ClientDisplay; children?: Child }): JSX.Element {
  const { client } = props;
  const links = [
    { href: client.clientUri, label: 'Home page' },
    { href: client.policyUri, label: 'Privacy policy' },
    { href: client.tosUri, label: 'Terms of service' },
  ].filter((link): link is { href: string; label: string } => link.href !== undefined);
  return (
    <section class="client">
      {client.logoUri === undefined ? null : (
        <img src={client.logoUri} alt={`${clientDisplayName(client)} logo`} width="64" height="64" />
      )}
      <p>{props.children}</p>
      {links.length === 0 ? null : (
        <p>
          {links.map((link) => (
            <>
              {' '}
              <a href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
            </>
          ))}
        </p>
      )}
    </section>
  );
}

export function clientDisplayName(client: ClientDisplay): string {
  return client.name ?? client.clientId;
}

export function DecisionOutcome(props: { approved: boolean; clientId: string }): JSX.Element {
  return props.approved ? (
    <p>You approved <strong>{props.clientId}</strong>.</p>
  ) : (
    <p>You denied <strong>{props.clientId}</strong>.</p>
  );
}

function defaultLoginPage(params: LoginPageParams): JSX.Element {
  const { transactionId, csrfToken, offersPassword = true, loginMethods = [] } = params;
  // [^views.2]
  return (
    <Layout title="Login">
      <h1>Login</h1>
      <ClientSummary client={params.client}>
        Sign in to continue to <strong>{clientDisplayName(params.client)}</strong>.
      </ClientSummary>
      <FormError error={params.error} remainingAttempts={params.remainingAttempts} />
      {offersPassword ? (
        <LoginMethodForm loginMethod={PASSWORD_LOGIN_ID} transactionId={transactionId} csrfToken={csrfToken}>
          <CredentialFields username={params.loginHint ?? ''} />
          <button type="submit">Login</button>
        </LoginMethodForm>
      ) : null}
      {loginMethods.map((method, index) => (
        <>
          {offersPassword || index > 0 ? <hr /> : null}
          {method}
        </>
      ))}
      {offersPassword || loginMethods.length > 0 ? null : (
        <p>No login method is available. Start again from the application.</p>
      )}
    </Layout>
  );
}

function defaultConsentPage(params: ConsentPageParams): JSX.Element {
  return (
    <Layout title="Consent">
      <h1>Authorize Application</h1>
      <ClientSummary client={params.client}>
        Client <strong>{clientDisplayName(params.client)}</strong> is requesting access to the following scopes:
      </ClientSummary>
      <ScopeList scopes={params.scopes} />
      <form method="post" action={buildTransactionPath('/consent', params.transactionId)}>
        <input type="hidden" name="transaction_id" value={params.transactionId} />
        <input type="hidden" name="csrf_token" value={params.csrfToken} />
        <button type="submit" name="action" value="approve">Approve</button>
        <button type="submit" name="action" value="deny">Deny</button>
      </form>
    </Layout>
  );
}

function defaultErrorPage(params: ErrorPageParams): JSX.Element {
  return (
    <Layout title="Error">
      <h1>Error</h1>
      <p>{params.error}</p>
      {params.errorDescription ? <p>{params.errorDescription}</p> : null}
    </Layout>
  );
}

function defaultFormPostPage(params: FormPostPageParams): JSX.Element {
  return (
    <Layout title="Submit This Form">
      <form method="post" action={params.action}>
        {Object.entries(params.fields).map(([name, value]) => (
          <input type="hidden" name={name} value={value} />
        ))}
        <noscript>
          <button type="submit">Continue</button>
        </noscript>
      </form>
      {raw('<script>document.forms[0].submit();</script>')}
    </Layout>
  );
}

export const defaultViews: Views = {
  loginPage: defaultLoginPage,
  consentPage: defaultConsentPage,
  errorPage: defaultErrorPage,
  formPostPage: defaultFormPostPage,
};

export function createViews(overrides?: Partial<Views>): Views {
  if (!overrides) return defaultViews;
  return { ...defaultViews, ...overrides };
}
