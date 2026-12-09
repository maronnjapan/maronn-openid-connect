import { notFound } from 'next/navigation';
import { buildTransactionPath } from '@maronn-openid-connect/core';
import { ClientSummary, clientDisplayName } from '../_oidc-provider/client-summary';
import { ErrorView } from '../_oidc-provider/error-view';
import { transactionReferenceOf } from '../_oidc-provider/pages/page-request';
import { dependencies } from '../_oidc-provider/provider';
import { prepareConsent } from './pipeline';

// The page renders the transaction named by this browser's transaction cookie,
// so it must always render dynamically (never from a static cache). No cache
// may store it either: a page cannot set response headers, so the headers() of
// next.config.mjs send it with Cache-Control: no-store, as every other screen.
// Without them, Next.js sends a dynamic page with Cache-Control: private,
// no-cache, no-store, max-age=0, must-revalidate.
export const dynamic = 'force-dynamic';

/**
 * Render the consent form only when the URL transaction ID matches the cookie.
 * Preserve transaction_id in the action URL and hidden field, and csrf_token in
 * its hidden field: the submit handler requires all references to match.
 *
 * The page holds no OIDC logic: prepareConsent() (pipeline.ts) finds the
 * transaction through the transaction cookie and returns what the form
 * shows — the scopes THIS End-User can actually grant, and the client asking
 * for the authorization by its client_name, logo and policy links (OIDC
 * Dynamic Client Registration 1.0 §2, client-summary.tsx), or its client_id
 * when it registered no name. A transaction this browser may not continue
 * ends on the not-found screen of the page (not-found.tsx).
 *
 * When the signing keys cannot be loaded the page renders the error screen
 * instead, as every endpoint of the OP stops then. A page cannot choose its
 * status code, so the status is not 503.
 */
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ transaction_id?: string | string[] }> }) {
  const query = await searchParams;
  const deps = await dependencies();
  if (!deps) return <ErrorView error="server_error" description="Failed to load signing key" />;

  const screen = await prepareConsent(deps, await transactionReferenceOf(query));
  if (screen.kind === 'error') notFound();

  return (
    <main>
      <h1>Authorize Application</h1>
      <ClientSummary client={screen.client}>
        Client <strong>{clientDisplayName(screen.client)}</strong> is requesting access to the following
        scopes:
      </ClientSummary>
      <ul>
        {screen.scopes.map((scope) => (
          <li key={scope}>{scope}</li>
        ))}
      </ul>
      {/*
        The submit buttons carry the authorization decision (OIDC Core 1.0
        §3.1.2.4). The validate-decision step accepts exactly 'approve' and
        'deny' and rejects everything else, so keep both values when
        customizing this markup: renaming 'approve' makes every approval fail
        with an error page.
      */}
      <form method="post" action={buildTransactionPath('/consent/decision', screen.transactionId)}>
        <input type="hidden" name="transaction_id" value={screen.transactionId} />
        <input type="hidden" name="csrf_token" value={screen.csrfToken} />
        <button type="submit" name="action" value="approve">
          Approve
        </button>
        <button type="submit" name="action" value="deny">
          Deny
        </button>
      </form>
    </main>
  );
}
