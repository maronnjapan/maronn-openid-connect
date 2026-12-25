import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../../../test-support/context';
import { storeTransaction } from '../../../../test-support/fixtures';
import type { PageRedirect } from '../../pages/react-page';
import { edge } from '../../provider';
import type { ProviderResponse } from '../handler';
import { consentAnswerRoute, consentPage } from './pages';
import { prepareConsent } from './pipeline';

// The functions of steps.config.ts are wired in by the CLI, so no step of this app answers in place of the screen.
vi.mock('./pipeline', async (importActual) => {
  const actual = await importActual<typeof import('./pipeline')>();
  return { ...actual, prepareConsent: vi.fn(actual.prepareConsent) };
});

/** The page of a transaction this browser is in, for a query. */
async function rendered(query: string): Promise<ReactNode | PageRedirect | undefined> {
  const { deps, stores } = await providerDependencies();
  await storeTransaction(stores, 'txn-1', { scope: 'openid profile', clientId: 'rp-1' });
  const request = providerRequestTo('/consent' + query, { headers: { Cookie: '__Host-oidc_txn=txn-1' } });
  return consentPage.render({ request, deps, edge, loginMethodViews: [], Script: () => null });
}

/** The HTML of the screen a page shows. */
function htmlOf(page: ReactNode | PageRedirect): string {
  if (typeof page === 'object' && page !== null && 'redirectTo' in page) throw new Error(`The page sends the browser to ${page.redirectTo}`);
  return renderToStaticMarkup(page);
}

describe('consentPage', () => {
  // OIDC Core 1.0 §3.1.2.4: the form carries the End-User's decision.
  it('should render the scopes and the form that posts the decision to /consent/decision', async () => {
    const html = htmlOf(await rendered('?transaction_id=txn-1'));

    expect(html).toContain('<ul><li>openid</li><li>profile</li></ul>');
    expect(html).toContain('<strong>rp-1</strong>');
    expect(html).toContain('<form action="/consent/decision?transaction_id=txn-1" method="post">');
    expect(html).toContain('<input type="hidden" name="csrf_token" value="csrf-txn-1"/>');
    expect(html).toContain('<button type="submit" value="approve" name="action">');
    expect(html).toContain('<button type="submit" value="deny" name="action">');
  });

  it('should render nothing when the URL names another transaction than the cookie', async () => {
    expect(await rendered('?transaction_id=txn-2')).toBeUndefined();
  });

  // A page of Next.js decides neither the status, the headers nor the body, so a route sends the response.
  it('should send the browser to /consent/answer when a function answers in place of the screen', async () => {
    vi.mocked(prepareConsent).mockResolvedValueOnce({ kind: 'response', response: { status: 403 } });

    expect(await rendered('?transaction_id=txn-1')).toEqual({ redirectTo: 'https://op.example.com/consent/answer?transaction_id=txn-1' });
  });
});

describe('consentAnswerRoute', () => {
  async function answered(): Promise<ProviderResponse> {
    const { deps } = await providerDependencies();
    return consentAnswerRoute.handlers.GET({ request: providerRequestTo('/consent/answer?transaction_id=txn-1'), deps, edge });
  }

  it('should send the response of the function as it is', async () => {
    vi.mocked(prepareConsent).mockResolvedValueOnce({ kind: 'response', response: { status: 403, headers: { 'X-Policy': 'closed' }, body: { closed: true } } });

    expect(await answered()).toMatchObject({ status: 403, headers: { 'X-Policy': 'closed' }, body: '{"closed":true}' });
  });

  it('should go back to the screen when no function answers', async () => {
    expect(await answered()).toMatchObject({ status: 303, headers: { Location: 'https://op.example.com/consent?transaction_id=txn-1' } });
  });
});
