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

  const verified = await verifyGoogleLoginCallback(deps, input, config.googleLogin);
  if ('kind' in verified) return verified;
  const { transactionId, user } = verified;

  const loaded = await loadTransactionById(deps, transactionId);
  if ('kind' in loaded) return loaded;
  const { transaction } = loaded;

  const login = await decideLoginCompletion(deps, transactionId, transaction, user, input.request);
  if (login.kind !== 'complete') return login;

  await discardSessionForFreshLogin(deps, input, transactionId, transaction);

  const { sessionId, authTime } = await establishBrowserSession(deps, user.subject, login.loginMethods);

  const returned = await returnToScreen(deps, transactionId, transaction, sessionId);
  if (returned) return returned;

  const outcome = await handOffToConsent(deps, transactionId, user.subject, sessionId, authTime);

  return outcome;
}
