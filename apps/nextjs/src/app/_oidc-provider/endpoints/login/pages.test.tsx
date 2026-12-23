import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../../../test-support/context';
import { storeTransaction } from '../../../../test-support/fixtures';
import type { AuthTransaction } from '../../core';
import type { ProviderConfig } from '../../config';
import type { PageInput } from '../../pages/react-page';
import { edge } from '../../provider';
import { loginPage } from './pages';

/** The page of a transaction this browser is in, for a query. */
async function rendered(
  query: string,
  input: { transaction?: Partial<AuthTransaction>; config?: Partial<ProviderConfig> } = {},
): Promise<ReactNode | undefined> {
  const { deps, stores } = await providerDependencies({ options: { config: input.config } });
  await storeTransaction(stores, 'txn-1', input.transaction);
  const request = providerRequestTo('/login' + query, { headers: { Cookie: '__Host-oidc_txn=txn-1' } });
  const Script: PageInput['Script'] = ({ src }) => <script src={src} data-after-react="" />;
  return loginPage.render({ request, deps, edge, Script });
}

describe('loginPage', () => {
  // OIDC Core 1.0 §3.1.2.1: login_hint pre-fills the username.
  it('should render the form that posts the transaction and its csrf_token to /login/submit', async () => {
    const html = renderToStaticMarkup(await rendered('?transaction_id=txn-1', { transaction: { loginHint: 'alice@example.com' } }));

    expect(html).toContain('<form action="/login/submit?transaction_id=txn-1" method="post">');
    expect(html).toContain('<input type="hidden" name="transaction_id" value="txn-1"/>');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-txn-1"/>');
    expect(html).toContain('value="alice@example.com"');
    expect(html).not.toContain('role="alert"');
  });

  it('should show the failure and the attempts left after wrong credentials', async () => {
    const html = renderToStaticMarkup(await rendered('?transaction_id=txn-1&error=invalid_credentials&remaining=4'));

    expect(html).toContain('Invalid credentials. Attempts remaining: 4');
  });

  it('should render nothing when the URL names another transaction than the cookie', async () => {
    expect(await rendered('?transaction_id=txn-2')).toBeUndefined();
  });

  it('should load the script of the Google button with the Script of the framework', async () => {
    const html = renderToStaticMarkup(await rendered('?transaction_id=txn-1', { config: { googleLogin: { clientId: 'google-client' } } }));

    expect(html).toContain('<script src="https://accounts.google.com/gsi/client" data-after-react="">');
    expect(html).toContain('data-login_uri="https://op.example.com/login/google"');
  });
});
