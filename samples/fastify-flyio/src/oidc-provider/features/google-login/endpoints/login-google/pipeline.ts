import type { ProviderDependencies } from '../../../../endpoints/handler.js';
import type { GoogleLoginCallbackInput, GoogleLoginOutcome } from './outcome.js';
import { decideLoginCompletion } from './steps/decide-login-completion.js';
import { discardSessionForFreshLogin } from './steps/discard-session-for-fresh-login.js';
import { establishBrowserSession } from './steps/establish-session.js';
import { handOffToConsent } from './steps/hand-off-to-consent.js';
import { loadTransactionById } from './steps/load-transaction.js';
import { returnToScreen } from './steps/return-to-screen.js';
import { verifyGoogleLoginCallback } from './steps/verify-google-callback.js';

export type { GoogleLoginOutcome } from './outcome.js';

export async function completeGoogleLogin(
  deps: ProviderDependencies,
  input: GoogleLoginCallbackInput,
): Promise<GoogleLoginOutcome> {
  const config = deps.config;
  if (!config.googleLogin) {
    return { kind: 'not_configured' };
  }

  // [verify-google-callback] Google の ID トークンと nonce を検証する
  const verified = await verifyGoogleLoginCallback(deps, input, config.googleLogin);
  if ('kind' in verified) return verified;
  const { transactionId, user } = verified;

  // [load-transaction] nonce を発行したトランザクションを読み込む
  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return loaded;
  const { transaction } = loaded;

  // [decide-login-completion] ログインを終えるか、次の方式を求めるかを決める — OIDC Core 1.0 §3.1.2.3
  const login = await decideLoginCompletion(deps, transactionId, transaction, user, input.request);
  if (login.kind !== 'complete') return login;

  // [discard-session-for-fresh-login] prompt=login: 既存のセッションを破棄する — OIDC Core 1.0 §3.1.2.1
  await discardSessionForFreshLogin(deps, input, transactionId, transaction);

  // [establish-session] ブラウザに OP のセッションを確立する — OIDC Core 1.0 §3.1.2.3
  const { sessionId, authTime } = await establishBrowserSession(deps, user.subject, login.loginMethods);

  // [return-to-screen] ログインを求めた OP の画面へ戻す
  const returned = await returnToScreen(deps, transactionId, transaction, sessionId);
  if (returned) return returned;

  // [hand-off-to-consent] 認証したサブジェクトを同意のために保存する
  const outcome = await handOffToConsent(deps, transactionId, user.subject, sessionId, authTime);

  return outcome;
}
