import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { buildTransactionPath } from '@maronn-openid-connect/core';
import { ClientSummary, clientDisplayName } from '../_oidc-provider/client-summary';
import type { LoginMethodDescription } from '../_oidc-provider/endpoints/login/login-method';
import { describeLoginScreen } from '../_oidc-provider/endpoints/login/steps/describe-login-screen';
import { loadTransaction } from '../_oidc-provider/endpoints/login/steps/load-transaction';
import { ErrorView } from '../_oidc-provider/error-view';
import { features } from '../_oidc-provider/features/enabled';
import { loginMethodsOf } from '../_oidc-provider/features/feature';
import { SIGNING_KEYS_UNAVAILABLE_DESCRIPTION } from '../_oidc-provider/http';
import { dependencies } from '../_oidc-provider/provider';
import { transactionReferenceOfPage, type LoginPageQuery } from './request';

// The page renders the transaction named by this browser's transaction cookie,
// so it must always render dynamically (never from a static cache). No cache
// may store it either: a page cannot set response headers, so the headers() of
// next.config.mjs send it with Cache-Control: no-store, as every other screen.
// Without them, Next.js sends a dynamic page with Cache-Control: private,
// no-cache, no-store, max-age=0, must-revalidate.
export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<LoginPageQuery>;
}

/**
 * Render the login form only when the URL transaction ID matches the cookie.
 * Preserve transaction_id in the action URL and hidden field, and csrf_token in
 * its hidden field: the submit handler requires all references to match.
 *
 * Each block calls one step of the login endpoint
 * (_oidc-provider/endpoints/login/steps/), the same functions the pipelines of
 * the other frameworks call for GET /login: load the transaction of the
 * cookie, then describe the screen. Above the form it shows the client asking
 * for the authorization: its client_name, logo_uri, policy_uri and tos_uri
 * (OIDC Dynamic Client Registration 1.0 §2, client-summary.tsx); below it, the
 * other ways to sign in the features offer.
 *
 * A browser in no transaction, or one whose transaction is unknown, finished
 * or expired, gets the not-found screen (not-found.tsx, HTTP 404). When the
 * signing keys cannot be loaded the OP stops every endpoint, as the Route
 * Handlers do with 503; a page cannot choose its status, so it renders the
 * error screen instead.
 */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const query = await searchParams;
  const deps = await dependencies();
  if (deps === undefined) return <ErrorView error="server_error" description={SIGNING_KEYS_UNAVAILABLE_DESCRIPTION} />;

  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, transactionReferenceOfPage(await headers(), query));
  if ('kind' in loaded) notFound();

  // [describe-login-screen] ログイン画面の表示内容を組み立てる — OIDC Core 1.0 §3.1.2.1 (login_hint)
  const screen = await describeLoginScreen(deps, loaded.transactionId, loaded.transaction);

  const errorMessage =
    query.error === 'invalid_credentials'
      ? `Invalid credentials${query.remaining ? `. Attempts remaining: ${query.remaining}` : ''}`
      : null;

  return (
    <main>
      <h1>Login</h1>
      <ClientSummary client={screen.client}>
        Sign in to continue to <strong>{clientDisplayName(screen.client)}</strong>.
      </ClientSummary>
      {errorMessage ? (
        <p role="alert" style={{ color: 'red' }}>
          {errorMessage}
        </p>
      ) : null}
      <form method="post" action={buildTransactionPath('/login/submit', screen.transactionId)}>
        <input type="hidden" name="transaction_id" value={screen.transactionId} />
        <input type="hidden" name="csrf_token" value={screen.csrfToken} />
        <div>
          <label htmlFor="username">Username:</label>
          {/* OIDC Core 1.0 §3.1.2.1: login_hint MAY pre-fill the username. It is
              an untrusted hint, used for the initial value only. */}
          <input
            type="text"
            id="username"
            name="username"
            defaultValue={screen.loginHint}
            required
          />
        </div>
        <div>
          <label htmlFor="password">Password:</label>
          <input type="password" id="password" name="password" required />
        </div>
        <button type="submit">Login</button>
      </form>
      {renderLoginMethods(screen.loginMethods)}
    </main>
  );
}

/**
 * ほかのログイン方法の表示内容を、それぞれの方法の `render()` で描画して返す。
 *
 * 表示内容は、`describe-login-screen` のステップが、機能のログイン方法ごとに組み立てたものである（Google でのログインなど）。
 * 同じ `id` のログイン方法で描画し、並びは変えない。
 */
function renderLoginMethods(descriptions: readonly LoginMethodDescription[]): ReactNode[] {
  const methods = loginMethodsOf(features);
  return descriptions.flatMap(({ id, view }) => {
    const method = methods.find((candidate) => candidate.id === id);
    return method === undefined ? [] : [<div key={id}>{method.render(view)}</div>];
  });
}
