/**
 * Login step (screen routing layer).
 *
 * loginPage is the login form (GET /login) and loginSubmitRoute is what the
 * form posts to (POST /login/submit). Neither holds OIDC logic: prepareLogin()
 * and submitLogin() (pipeline.ts) find the transaction, check the form,
 * authenticate the End-User and establish the OP session, and report what
 * happened as an outcome; this file turns the outcome into the form or a
 * redirect. Restyle the form here.
 *
 * The file is named pages.tsx, not page.tsx: the editor plugin of Next.js
 * takes every page.* below app/ for a page of the App Router, and reports the
 * exports of this one as errors.
 */
import type { ReactNode } from 'react';
import { ClientSummary, clientDisplayName } from '../../client-summary';
import { AuthTransactionErrorCode, buildTransactionPath } from '../../core';
import { features } from '../../features/enabled';
import { loginMethodViewsOf } from '../../features/feature';
import { redirectToErrorPage } from '../../pages/error-redirect';
import { pageUrl, redirectFromPage, type PageInput, type PageRedirect, type ProviderPage } from '../../pages/react-page';
import { redirectWithCookies } from '../../pages/respond';
import { toResponse, type EndpointInput, type ProviderResponse, type ProviderRoute } from '../handler';
import type { LoginMethodDisplay } from './login-method';
import { prepareLogin, submitLogin } from './pipeline';
import { loginRequestOf, loginSubmissionOf } from './request';

export const loginPage = { path: '/login', render: renderLoginPage } satisfies ProviderPage;
export const loginAnswerRoute = { path: '/login/answer', handlers: { GET: answerLoginPage } } satisfies ProviderRoute;
export const loginSubmitRoute = { path: '/login/submit', handlers: { POST: submitLoginForm } } satisfies ProviderRoute;

/**
 * ログインフォームを描画して返し、このブラウザが続けられるトランザクションがなければ `undefined` を返す（`GET /login`）。
 *
 * フォームは、URL の `transaction_id` がトランザクションの Cookie と一致するときだけ描画する。
 * 送信を受ける処理（`submitLogin()`）は、Cookie、URL、フォームの値がすべて一致することを求めるので、`transaction_id` はフォームの送信先の URL と隠しフィールドに、`csrf_token` は隠しフィールドに残す。
 * トランザクションの Cookie がないとき、トランザクションが見つからない、終わっている、期限切れのどれかのときは、`undefined` を返す。
 *
 * フォームの上には、認可を求めているクライアントの `client_name`、`logo_uri`、`policy_uri`、`tos_uri` を表示する（OIDC Dynamic Client Registration 1.0 §2、client-summary.tsx）。
 * クエリに `error=invalid_credentials` があれば、認証に失敗したことと、残りの試行回数（`remaining`）を表示する。
 *
 * `steps.config.ts` の関数が応答を返したときは、フォームを描画せず、`/login/answer` へ移す（`answerLoginPage()`）。
 */
async function renderLoginPage({ request, deps, Script }: PageInput): Promise<ReactNode | PageRedirect | undefined> {
  const screen = await prepareLogin(deps, loginRequestOf(request));
  if (screen.kind === 'error') return undefined;
  if (screen.kind === 'response') return redirectFromPage(deps.config.issuer, '/login/answer', request);

  const query = new URLSearchParams(request.query);
  const errorMessage =
    query.get('error') === 'invalid_credentials'
      ? `Invalid credentials${query.get('remaining') ? `. Attempts remaining: ${query.get('remaining')}` : ''}`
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
      <LoginMethods loginMethods={screen.loginMethods} Script={Script} />
    </main>
  );
}

/**
 * `steps.config.ts` の関数がログイン画面の代わりに返した応答を、そのまま送る（`GET /login/answer`）。
 *
 * Next.js のページは、ステータスもヘッダーも本文も決められないので、`renderLoginPage()` はこのルートへ移す。
 * ここで同じステップと関数をもう一度動かし、応答を得る。
 * 関数が今度は応答を返さなければ、ログイン画面へ戻す。
 */
async function answerLoginPage({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const screen = await prepareLogin(deps, loginRequestOf(request));
  if (screen.kind === 'response') return toResponse(screen.response);
  return redirectWithCookies(pageUrl(deps.config.issuer, '/login', request), [], 303);
}

/**
 * ログインフォームの送信を処理し、次の画面へリダイレクトする（`POST /login/submit`）。
 *
 * 認証に成功すると、OP のセッションの Cookie を付けて `/consent` へ 303 でリダイレクトする。
 * 認証情報が誤っていて試行回数が残っていれば、`error=invalid_credentials` と残りの回数（`remaining`）を付けて `/login` へ 303 でリダイレクトし、フォームを再表示させる。
 * 試行回数を使い切ったとき、フォームが別オリジンから送られたとき、トランザクションが見つからないか期限切れのとき、`csrf_token` が一致しないときは、OP のエラー画面へ 303 でリダイレクトする。
 * URL はどれも、リクエストの URL ではなく設定の `issuer` から作る（OIDC Discovery 1.0 §3、RFC 9700 §2.1）。
 */
async function submitLoginForm({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  const issuer = deps.config.issuer;
  const outcome = await submitLogin(deps, await loginSubmissionOf(request));

  if (outcome.kind === 'error') return redirectToErrorPage(issuer, outcome.error, outcome.errorDescription);
  if (outcome.kind === 'response') return toResponse(outcome.response);
  if (outcome.kind === 'locked_out') {
    return redirectToErrorPage(
      issuer,
      AuthTransactionErrorCode.MaxAttemptsExceeded,
      'Too many login attempts. Start again from the application.',
    );
  }
  if (outcome.kind === 'invalid_credentials') {
    // The same form again, with the failure shown: the login page reads both from the query.
    const retry = new URL(buildTransactionPath('/login', outcome.screen.transactionId), issuer);
    retry.searchParams.set('error', 'invalid_credentials');
    retry.searchParams.set('remaining', String(outcome.remainingAttempts));
    return redirectWithCookies(retry.toString(), [], 303);
  }
  // Signed in: set the OP session cookie and continue to the consent step.
  return redirectWithCookies(
    new URL(buildTransactionPath('/consent', outcome.transactionId), issuer).toString(),
    outcome.cookies,
    303,
  );
}

/**
 * 機能が加えるログイン方法（Google でのログインなど）を、フォームの下に描画する。
 *
 * ログイン方法が返した値は、`id` が同じ描画（`features/feature.ts` の `loginMethodViews`）に渡す。
 * 描画のないログイン方法は表示しない。
 */
function LoginMethods({ loginMethods, Script }: { loginMethods: LoginMethodDisplay[]; Script: PageInput['Script'] }) {
  const views = loginMethodViewsOf(features);
  return loginMethods.flatMap(({ id, display }) =>
    views
      .filter((view) => view.id === id)
      .map((view) => <div key={id}>{view.render(display, { Script })}</div>),
  );
}
