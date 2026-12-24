import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../../../test-support/context';
import { storeTransaction } from '../../../../test-support/fixtures';
import type { AuthTransaction } from '../../core';
import type { ProviderConfig } from '../../config';
import type { PageInput, PageRedirect } from '../../pages/react-page';
import { edge } from '../../provider';
import type { ProviderResponse } from '../handler';
import { loginAnswerRoute, loginPage } from './pages';
import { prepareLogin } from './pipeline';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline')>();
  return { ...actual, prepareLogin: vi.fn(actual.prepareLogin) };
});

/** The page of a transaction this browser is in, for a query. */
async function rendered(
  query: string,
  input: { transaction?: Partial<AuthTransaction>; config?: Partial<ProviderConfig> } = {},
): Promise<ReactNode | PageRedirect | undefined> {
  const { deps, stores } = await providerDependencies({ options: { config: input.config } });
  await storeTransaction(stores, 'txn-1', input.transaction);
  const request = providerRequestTo('/login' + query, { headers: { Cookie: '__Host-oidc_txn=txn-1' } });
  const Script: PageInput['Script'] = ({ src }) => <script src={src} data-after-react="" />;
  return loginPage.render({ request, deps, edge, Script });
}

/** The HTML of the screen a page shows. */
function htmlOf(page: ReactNode | PageRedirect): string {
  if (typeof page === 'object' && page !== null && 'redirectTo' in page) throw new Error(`The page sends the browser to ${page.redirectTo}`);
  return renderToStaticMarkup(page);
}

describe('loginPage', () => {
  // OIDC Core 1.0 §3.1.2.1: login_hint pre-fills the username.
  it('should render the form that posts the transaction and its csrf_token to /login/submit', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1', { transaction: { loginHint: 'alice@example.com' } }));

    expect(html).toContain('<form action="/login/submit?transaction_id=txn-1" method="post">');
    expect(html).toContain('<input type="hidden" name="transaction_id" value="txn-1"/>');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-txn-1"/>');
    expect(html).toContain('value="alice@example.com"');
    expect(html).not.toContain('role="alert"');
  });

  it('should show the failure and the attempts left after wrong credentials', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1&error=invalid_credentials&remaining=4'));

    expect(html).toContain('Invalid credentials. Attempts remaining: 4');
  });

  it('should render nothing when the URL names another transaction than the cookie', async () => {
    expect(await rendered('?transaction_id=txn-2')).toBeUndefined();
  });

  it('should load the script of the Google button with the Script of the framework', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1', { config: { googleLogin: { clientId: 'google-client' } } }));

    expect(html).toContain('<script src="https://accounts.google.com/gsi/client" data-after-react="">');
    expect(html).toContain('data-login_uri="https://op.example.com/login/google"');
  });

  // A page of Next.js decides neither the status, the headers nor the body, so a route sends the response.
  it('should send the browser to /login/answer when a function answers in place of the screen', async () => {
    vi.mocked(prepareLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403 } });

    expect(await rendered('?transaction_id=txn-1')).toEqual({ redirectTo: 'https://op.example.com/login/answer?transaction_id=txn-1' });
  });
});

describe('loginAnswerRoute', () => {
  async function answered(): Promise<ProviderResponse> {
    const { deps } = await providerDependencies();
    return loginAnswerRoute.handlers.GET({ request: providerRequestTo('/login/answer?transaction_id=txn-1'), deps, edge });
  }

  it('should send the response of the function as it is', async () => {
    vi.mocked(prepareLogin).mockResolvedValueOnce({ kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } });

    expect(await answered()).toMatchObject({ status: 403, headers: { 'X-Policy': 'closed' }, body: '{"closed":true}' });
  });

  it('should go back to the screen when no function answers', async () => {
    expect(await answered()).toMatchObject({ status: 303, headers: { Location: 'https://op.example.com/login?transaction_id=txn-1' } });
  });
});
