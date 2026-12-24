import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { providerDependencies, providerRequestTo } from '../../../../test-support/context';
import { storeTransaction } from '../../../../test-support/fixtures';
import { edge } from '../../provider';
import { consentPage } from './pages';

/** The page of a transaction this browser is in, for a query. */
async function rendered(query: string): Promise<ReactNode | undefined> {
  const { deps, stores } = await providerDependencies();
  await storeTransaction(stores, 'txn-1', { scope: 'openid profile', clientId: 'rp-1' });
  const request = providerRequestTo('/consent' + query, { headers: { Cookie: '__Host-oidc_txn=txn-1' } });
  return consentPage.render({ request, deps, edge, Script: () => null });
}

describe('consentPage', () => {
  // OIDC Core 1.0 §3.1.2.4: the form carries the End-User's decision.
  it('should render the scopes and the form that posts the decision to /consent/decision', async () => {
    const html = renderToStaticMarkup(await rendered('?transaction_id=txn-1'));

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
});
