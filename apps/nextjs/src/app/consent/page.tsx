import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { buildTransactionPath } from '@maronn-openid-connect/core';
import { ClientSummary, clientDisplayName } from '../_oidc-provider/client-summary';
import { describeConsentScreen } from '../_oidc-provider/endpoints/consent/steps/describe-consent-screen';
import { loadTransaction } from '../_oidc-provider/endpoints/consent/steps/load-transaction';
import { ErrorView } from '../_oidc-provider/error-view';
import { SIGNING_KEYS_UNAVAILABLE_DESCRIPTION } from '../_oidc-provider/http';
import { dependencies } from '../_oidc-provider/provider';
import { transactionReferenceOfPage, type ConsentPageQuery } from './request';

// The page renders the transaction named by this browser's transaction cookie,
// so it must always render dynamically (never from a static cache). No cache
// may store it either: a page cannot set response headers, so the headers() of
// next.config.mjs send it with Cache-Control: no-store, as every other screen.
// Without them, Next.js sends a dynamic page with Cache-Control: private,
// no-cache, no-store, max-age=0, must-revalidate.
export const dynamic = 'force-dynamic';

interface ConsentPageProps {
  searchParams: Promise<ConsentPageQuery>;
}

/**
 * Render the consent form only when the URL transaction ID matches the cookie.
 * Preserve transaction_id in the action URL and hidden field, and csrf_token in
 * its hidden field: the submit handler requires all references to match.
 *
 * Each block calls one step of the consent endpoint
 * (_oidc-provider/endpoints/consent/steps/), the same functions the pipelines
 * of the other frameworks call for GET /consent: load the transaction of the
 * cookie, then describe the screen. It shows the client asking for the
 * authorization by its client_name, logo and policy links (OIDC Dynamic
 * Client Registration 1.0 §2, client-summary.tsx), or its client_id when it
 * registered no name, and the scopes this End-User can grant.
 *
 * A browser in no transaction, or one whose transaction is unknown, finished
 * or expired, gets the not-found screen (not-found.tsx, HTTP 404). When the
 * signing keys cannot be loaded the OP stops every endpoint, as the Route
 * Handlers do with 503; a page cannot choose its status, so it renders the
 * error screen instead.
 */
export default async function ConsentPage({ searchParams }: ConsentPageProps) {
  const query = await searchParams;
  const deps = await dependencies();
  if (deps === undefined) return <ErrorView error="server_error" description={SIGNING_KEYS_UNAVAILABLE_DESCRIPTION} />;

  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, transactionReferenceOfPage(await headers(), query));
  if ('kind' in loaded) notFound();

  // [describe-consent-screen] 同意画面の表示内容を組み立てる
  // 表示するスコープは、このエンドユーザーが許可できるものに絞ってある（scopes.ts の `resolveGrantableScopes()`）。
  const screen = await describeConsentScreen(deps, loaded.transactionId, loaded.transaction);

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
        §3.1.2.4). decision/route.ts accepts exactly 'approve' and 'deny' and rejects
        everything else, so keep both values when customizing this markup:
        renaming 'approve' makes every approval fail with an error page.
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
