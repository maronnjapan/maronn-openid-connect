import type { LoginOutcome, LoginPreparation, LoginRequestInput, LoginSubmission } from './screen.js';
import { authenticateEndUser } from './steps/authenticate-user.js';
import { decideLoginCompletion } from './steps/decide-login-completion.js';
import { describeLoginScreen } from './steps/describe-login-screen.js';
import { discardSessionForFreshLogin } from './steps/discard-session-for-fresh-login.js';
import { establishBrowserSession } from './steps/establish-session.js';
import { handOffToConsent } from './steps/hand-off-to-consent.js';
import { loadTransaction } from './steps/load-transaction.js';
import { recordLoginFailure } from './steps/record-login-failure.js';
import { rejectCrossOriginFormPost } from './steps/reject-cross-origin-post.js';
import { returnToScreen } from './steps/return-to-screen.js';
import { validateLoginCsrfToken } from './steps/validate-csrf-token.js';
import type { ProviderDependencies } from '../handler.js';

export async function prepareLogin(
  deps: ProviderDependencies,
  input: LoginRequestInput,
): Promise<LoginPreparation> {
  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, input);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [describe-login-screen] ログイン画面の表示内容を組み立てる — OIDC Core 1.0 §3.1.2.1 (login_hint)
  const screen = await describeLoginScreen(deps, transactionId, transaction, input.request);

  return screen;
}

export async function submitLogin(deps: ProviderDependencies, input: LoginSubmission): Promise<LoginOutcome> {
  // [reject-cross-origin-post] 別オリジンからのフォーム POST を拒否する
  // [^login.pipeline.1]
  const sameOriginError = rejectCrossOriginFormPost(deps, input);
  if (sameOriginError) return sameOriginError;

  // [load-transaction] Cookie が指すトランザクションを読み込む
  const loaded = await loadTransaction(deps, input, [input.transactionId]);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [validate-csrf-token] csrf_token をトランザクションと照合する
  // [^login.pipeline.2]
  const csrfError = validateLoginCsrfToken(transaction, input.csrfToken);
  if (csrfError) return csrfError;

  // [authenticate-user] 選ばれたログイン方式で、エンドユーザーを認証する — OIDC Core 1.0 §3.1.2.3
  const user = await authenticateEndUser(deps, transactionId, transaction, input);
  if (user.kind === 'continue') return user;
  if (user.kind === 'failed') {
    // [record-login-failure] 失敗した試行を数える（ロックアウト）
    // [^login.pipeline.3]
    const failure = await recordLoginFailure(deps, transactionId, transaction);

    if (failure.canRetry) {
      // [describe-login-screen] ログイン画面の表示内容を組み立てる — OIDC Core 1.0 §3.1.2.1 (login_hint)
      const screen = await describeLoginScreen(deps, transactionId, transaction, input.request);

      return { kind: 'invalid_credentials', screen, remainingAttempts: failure.remainingAttempts };
    }
    return { kind: 'locked_out' };
  }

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
