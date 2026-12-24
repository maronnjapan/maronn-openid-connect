/** @jsxImportSource hono/jsx */
/**
 * CIBA authentication device screens (CIBA Core 1.0 §7.1),
 * screen routing layer.
 *
 * The user signs in at /ciba, reviews the pending requests addressed to them
 * (client, scopes, binding_message) and approves or denies. All three routes of
 * that UI are here; none of them holds logic. The steps of steps/ —
 * prepareCibaDevice(), submitCibaLogin() and submitCibaDecision() — mint the
 * login transaction, check the credentials, list the requests and record the
 * decision, and report what happened as an outcome (one box each of
 * `maronn-oidc graph --detail steps --endpoint ciba`). This file hands each
 * step the dependencies (ScreenInput) and the values of the request (the
 * mappers of ../../request.ts), and turns each outcome into a screen, with the
 * cookies the outcome carries. To customize the CIBA UI, edit this file or the
 * views in ../../views.tsx; the steps never have to change.
 */
import type { ProviderResponse } from '../../../../http.js';
import { renderErrorPage } from '../../../../pages/errors.js';
import { withCookies } from '../../../../pages/respond.js';
import type { ScreenInput, ScreenRoute } from '../../../../pages/screen.js';
import { renderView, type Views } from '../../../../views.js';
import {
  cibaViews,
  type CibaCompletedPageParams,
  type CibaLoginPageParams,
  type CibaPendingRequestsPageParams,
} from '../../views.js';
import { cibaDecisionSubmissionOf, cibaDeviceRequestOf, cibaLoginSubmissionOf } from '../../request.js';
import type { CibaOutcome } from './outcome.js';
import { prepareCibaDevice } from './steps/prepare-device.js';
import { submitCibaDecision } from './steps/submit-decision.js';
import { submitCibaLogin } from './steps/submit-login.js';

export const cibaRoute = { path: '/ciba', handlers: { GET: showCibaDevice } } satisfies ScreenRoute;
export const cibaLoginRoute = { path: '/ciba/login', handlers: { POST: signInCiba } } satisfies ScreenRoute;
export const cibaApproveRoute = { path: '/ciba/approve', handlers: { POST: decideCiba } } satisfies ScreenRoute;

/**
 * 認証デバイスのログインフォームを HTML で返す。
 *
 * ビューは `cibaViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 */
export function renderCibaLoginPage(views: Views, params: CibaLoginPageParams): Promise<ProviderResponse> {
  const screens = cibaViews(views);
  return renderView(<screens.cibaLoginPage {...params} />);
}

/**
 * 保留中のリクエストの承認画面を HTML で返す。
 *
 * ビューは `cibaViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 * ビューには、リクエストごとの `binding_message` も渡す（CIBA Core 1.0 §7.1）。
 *
 * @spec CIBA Core 1.0 §7.1
 */
export function renderCibaPendingRequestsPage(
  views: Views,
  params: CibaPendingRequestsPageParams,
): Promise<ProviderResponse> {
  const screens = cibaViews(views);
  return renderView(<screens.cibaPendingRequestsPage {...params} />);
}

/**
 * 承認か拒否を記録した後の完了画面を HTML で返す。
 *
 * ビューは `cibaViews()` で選ぶ（アプリが差し替えたビューか、既定のビュー）。
 */
export function renderCibaCompletedPage(views: Views, params: CibaCompletedPageParams): Promise<ProviderResponse> {
  const screens = cibaViews(views);
  return renderView(<screens.cibaCompletedPage {...params} />);
}

/**
 * ステップの結果に応じた画面で応答する。
 *
 * 結果の種類（`kind`）ごとに、次の画面を返す。
 * - `error`: 結果のステータスコードの OP のエラーページ
 * - `session_required`: ログインし直すよう求める 401 のエラーページ
 * - `invalid_decision`: `invalid_request` を示す 400 のエラーページ
 * - `locked_out`: 試行回数が多すぎることを示す 429 のエラーページ
 * - `login`: ログインフォーム（結果の Cookie を設定する）
 * - `invalid_credentials`: エラーと残りの試行回数を添えたログインフォーム
 * - `pending_requests`: 保留中のリクエストの一覧（結果の Cookie を設定する）
 * - `completed`: 完了画面
 */
async function respond(views: Views, outcome: CibaOutcome): Promise<ProviderResponse> {
  if (outcome.kind === 'error') return renderErrorPage(views, outcome);
  if (outcome.kind === 'session_required') {
    return renderErrorPage(views, {
      error: 'Sign in again to review this request',
      statusCode: 401,
    });
  }
  if (outcome.kind === 'invalid_decision') {
    return renderErrorPage(views, {
      error: 'invalid_request',
      errorDescription: 'decision must be approve or deny',
      statusCode: 400,
    });
  }
  if (outcome.kind === 'locked_out') {
    // ログイントランザクションは削除されているので、このフォームからは再試行できない。
    return renderErrorPage(views, {
      error: 'Too many login attempts',
      statusCode: 429,
    });
  }
  if (outcome.kind === 'login') {
    return withCookies(await renderCibaLoginPage(views, {
      loginTransactionId: outcome.loginTransactionId,
      csrfToken: outcome.csrfToken,
    }), outcome.cookies);
  }
  if (outcome.kind === 'invalid_credentials') {
    return renderCibaLoginPage(views, {
      loginTransactionId: outcome.loginTransactionId,
      csrfToken: outcome.csrfToken,
      error: 'Invalid credentials',
      remainingAttempts: outcome.remainingAttempts,
    });
  }
  if (outcome.kind === 'pending_requests') {
    return withCookies(
      await renderCibaPendingRequestsPage(views, { requests: outcome.requests }),
      outcome.cookies,
    );
  }
  return renderCibaCompletedPage(views, {
    approved: outcome.approved,
    clientId: outcome.clientId,
  });
}

/**
 * 保留中の一覧か、ログインフォームを返す（`GET /ciba`）。
 *
 * OP のセッションがあれば、そのユーザー宛ての保留中のリクエストの一覧を返す。
 * セッションがなければ、ログインフォームを、このブラウザに結び付けるバインディング Cookie を付けて返す。
 */
async function showCibaDevice({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [prepare-device] 保留中のリクエストを並べるか、ログインを始める
  const outcome = await prepareCibaDevice(deps, cibaDeviceRequestOf(request));

  return respond(views, outcome);
}

/** 送られたログインフォームで認証し、保留中の一覧で応答する（`POST /ciba/login`）。 */
async function signInCiba({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる
  const outcome = await submitCibaLogin(deps, await cibaLoginSubmissionOf(request));

  return respond(views, outcome);
}

/** 送られた承認か拒否を記録し、完了画面で応答する（`POST /ciba/approve`）。 */
async function decideCiba({ request, deps, views }: ScreenInput): Promise<ProviderResponse> {
  // [submit-decision] 保留中のリクエストを承認または拒否する — CIBA Core 1.0 §7.1 (authentication device)
  const outcome = await submitCibaDecision(deps, await cibaDecisionSubmissionOf(request));

  return respond(views, outcome);
}
