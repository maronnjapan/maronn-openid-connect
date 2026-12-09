import { notFound } from 'next/navigation';
import { buildTransactionPath } from '@maronn-openid-connect/core';
import { ClientSummary, clientDisplayName } from '../_oidc-provider/client-summary';
import type { LoginMethodDisplay } from '../_oidc-provider/endpoints/login/login-method';
import { ErrorView } from '../_oidc-provider/error-view';
import { features } from '../_oidc-provider/features/enabled';
import { loginMethodViewsOf } from '../_oidc-provider/features/feature';
import { transactionReferenceOf } from '../_oidc-provider/pages/page-request';
import { dependencies } from '../_oidc-provider/provider';
import { prepareLogin } from './pipeline';

// The page renders the transaction named by this browser's transaction cookie,
// so it must always render dynamically (never from a static cache). No cache
// may store it either: a page cannot set response headers, so the headers() of
// next.config.mjs send it with Cache-Control: no-store, as every other screen.
// Without them, Next.js sends a dynamic page with Cache-Control: private,
// no-cache, no-store, max-age=0, must-revalidate.
export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{
    transaction_id?: string | string[];
    error?: string;
    remaining?: string;
  }>;
}

/**
 * Render the login form only when the URL transaction ID matches the cookie.
 * Preserve transaction_id in the action URL and hidden field, and csrf_token in
 * its hidden field: the submit handler requires all references to match.
 *
 * The page holds no OIDC logic: prepareLogin() (pipeline.ts) finds the
 * transaction through the transaction cookie and returns what the form
 * shows. A transaction this browser may not continue (no cookie, an unknown,
 * finished or expired transaction) ends on the not-found screen of the page
 * (not-found.tsx).
 *
 * Above the form it shows the client asking for the authorization: its
 * client_name, logo_uri, policy_uri and tos_uri (OIDC Dynamic Client
 * Registration 1.0 §2, client-summary.tsx).
 *
 * When the signing keys cannot be loaded the page renders the error screen
 * instead, as every endpoint of the OP stops then. A page cannot choose its
 * status code, so the status is not 503.
 */
export default async function LoginPage({ searchParams }: LoginPageProps) {
  const query = await searchParams;
  const deps = await dependencies();
  if (!deps) return <ErrorView error="server_error" description="Failed to load signing key" />;

  const screen = await prepareLogin(deps, await transactionReferenceOf(query));
  if (screen.kind === 'error') notFound();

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
      <LoginMethods loginMethods={screen.loginMethods} />
    </main>
  );
}

/**
 * 機能が加えるログイン方法（Google でのログインなど）を、フォームの下に描画する。
 *
 * ログイン方法が返した値は、`id` が同じ描画（`features/feature.ts` の `loginMethodViews`）に渡す。
 * 描画のないログイン方法は表示しない。
 */
function LoginMethods({ loginMethods }: { loginMethods: LoginMethodDisplay[] }) {
  const views = loginMethodViewsOf(features);
  return loginMethods.flatMap(({ id, display }) =>
    views
      .filter((view) => view.id === id)
      .map((view) => <div key={id}>{view.render(display)}</div>),
  );
}
