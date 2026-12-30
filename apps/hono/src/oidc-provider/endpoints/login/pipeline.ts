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
  const loaded = await loadTransaction(deps, input);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  const screen = await describeLoginScreen(deps, transactionId, transaction, input.request);

  return screen;
}

export async function submitLogin(deps: ProviderDependencies, input: LoginSubmission): Promise<LoginOutcome> {
  // [^login.pipeline.1]
  const sameOriginError = rejectCrossOriginFormPost(deps, input);
  if (sameOriginError) return sameOriginError;

  const loaded = await loadTransaction(deps, input, [input.transactionId]);
  if ('kind' in loaded) return loaded;
  const { transactionId, transaction } = loaded;

  // [^login.pipeline.2]
  const csrfError = validateLoginCsrfToken(transaction, input.csrfToken);
  if (csrfError) return csrfError;

  const user = await authenticateEndUser(deps, transactionId, transaction, input);
  if (user.kind === 'continue') return user;
  if (user.kind === 'failed') {
    // [^login.pipeline.3]
    const failure = await recordLoginFailure(deps, transactionId, transaction);

    if (failure.canRetry) {
      const screen = await describeLoginScreen(deps, transactionId, transaction, input.request);

      return { kind: 'invalid_credentials', screen, remainingAttempts: failure.remainingAttempts };
    }
    return { kind: 'locked_out' };
  }

  const login = await decideLoginCompletion(deps, transactionId, transaction, user, input.request);
  if (login.kind !== 'complete') return login;

  await discardSessionForFreshLogin(deps, input, transactionId, transaction);

  const { sessionId, authTime } = await establishBrowserSession(deps, user.subject, login.loginMethods);

  const returned = await returnToScreen(deps, transactionId, transaction, sessionId);
  if (returned) return returned;

  const outcome = await handOffToConsent(deps, transactionId, user.subject, sessionId, authTime);

  return outcome;
}
