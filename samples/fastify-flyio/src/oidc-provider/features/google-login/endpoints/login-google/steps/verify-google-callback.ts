import {
  GOOGLE_CREDENTIAL_PARAM,
  GOOGLE_CSRF_TOKEN_PARAM,
  GoogleLoginError,
  handleGoogleLoginRedirect,
  resolveGoogleLoginSubject,
} from '@maronn-openid-connect/google-login';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import type { LoginError } from '../../../../../endpoints/login/screen.js';
import { step } from '../../../../../endpoints/step.js';
import type { GoogleLoginConfig } from '../../../config.js';
import type { GoogleCallbackCookieInput, GoogleCallbackSubmission } from '../outcome.js';

export const meta = step({
  id: 'verify-google-callback',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'validate',
  label: 'Google の ID トークンと nonce を検証する',
  function: 'verifyGoogleLoginCallback',
  consumes: [],
  produces: ['transactionId', 'subject'],
  removable: false,
});

/**
 * POST を検証し、ユーザーとトランザクションを特定する。
 *
 * `handleGoogleLoginRedirect()` で POST を検証してトランザクション ID と Google アカウントを取り出し、`resolveGoogleLoginSubject()` でアカウントに対応する OP のサブジェクトを取得して、その二つを返す。
 * POST の値は、ハンドラがフォームから読んだ `credential` と `g_csrf_token`（`submission`）と、ブラウザが送った `Cookie` ヘッダー（`browser`）である。
 * 検証器、`nonce` のストア、アカウントのリゾルバは `deps` から使う。
 *
 * 検証に失敗して `GoogleLoginError` が投げられたときは、エラーコード、メッセージ、ステータスコードを入れたエラー（`kind: 'error'`）を返す。
 * 呼び出し側はこのエラーをクライアントにリダイレクトせず、OP のエラーページに表示する。
 * `nonce` を検証するまでは、どのトランザクションの POST なのか OP には分からないためである。
 * `GoogleLoginError` 以外のエラーはそのまま投げる。
 */
export async function verifyGoogleLoginCallback(
  deps: Pick<ProviderDependencies, 'googleLoginNonceStore' | 'googleIdTokenVerifier' | 'googleAccountResolver'>,
  googleLogin: GoogleLoginConfig,
  browser: GoogleCallbackCookieInput,
  submission: GoogleCallbackSubmission,
): Promise<{ transactionId: string; subject: string } | LoginError> {
  try {
    // Cookie とボディの `g_csrf_token` の照合、ID トークンの検証、`nonce` によるトランザクションの特定を、この順に行う。
    // 照合を検証より先に行うのは、サーバー側で ID トークンを検証する手順を示した Google のドキュメントに従うためである。
    // `nonce` を最後に使うのは、検証を通らないトークンでレコードが消費されないようにするためである。
    const login = await handleGoogleLoginRedirect({
      params: {
        [GOOGLE_CREDENTIAL_PARAM]: submission.credential,
        [GOOGLE_CSRF_TOKEN_PARAM]: submission.csrfToken,
      },
      cookieHeader: browser.cookie,
      clientId: googleLogin.clientId,
      verifier: deps.googleIdTokenVerifier,
      nonceStore: deps.googleLoginNonceStore,
      hostedDomain: googleLogin.hostedDomain,
      requireVerifiedEmail: googleLogin.requireVerifiedEmail,
    });
    const subject = await resolveGoogleLoginSubject(login.account, deps.googleAccountResolver);
    return { transactionId: login.transactionId, subject };
  } catch (error) {
    if (!(error instanceof GoogleLoginError)) throw error;
    return {
      kind: 'error',
      code: error.code,
      error: error.code,
      errorDescription: error.message,
      statusCode: error.httpStatusCode,
    };
  }
}
