import {
  GoogleLoginError,
  handleGoogleLoginRedirect,
  resolveGoogleLoginSubject,
} from '@maronn-openid-connect/google-login';
import type { LoginError } from '../../../../../endpoints/login/screen.js';
import { step } from '../../../../../endpoints/step.js';
import type { ProviderDependencies } from '../../../../../dependencies.js';
import type { GoogleLoginConfig } from '../../../config.js';
import { GOOGLE_LOGIN_ID } from '../../../login-method.js';
import type { GoogleLoginCallbackInput } from '../outcome.js';

export const meta = step({
  id: 'verify-google-callback',
  endpoint: 'login-google',
  feature: 'google-login',
  kind: 'validate',
  label: 'Google の ID トークンと nonce を検証する',
  function: 'verifyGoogleLoginCallback',
  consumes: ['input'],
  produces: ['transactionId', 'user'],
  removable: false,
});

export async function verifyGoogleLoginCallback(
  deps: Pick<ProviderDependencies, 'googleLoginNonceStore' | 'googleIdTokenVerifier' | 'googleAccountResolver'>,
  input: GoogleLoginCallbackInput,
  googleLogin: GoogleLoginConfig,
): Promise<{ transactionId: string; user: { method: string; subject: string; amr: readonly string[] } } | LoginError> {
  const nonceStore = deps.googleLoginNonceStore;
  const verifier = deps.googleIdTokenVerifier;
  const accountResolver = deps.googleAccountResolver;
  try {
    // [^google-login.login-google.verify-google-callback.1]
    const login = await handleGoogleLoginRedirect({
      params: input.params,
      cookieHeader: input.cookie,
      clientId: googleLogin.clientId,
      verifier,
      nonceStore,
      hostedDomain: googleLogin.hostedDomain,
      requireVerifiedEmail: googleLogin.requireVerifiedEmail,
    });
    const subject = await resolveGoogleLoginSubject(login.account, accountResolver);
    return { transactionId: login.transactionId, user: { method: GOOGLE_LOGIN_ID, subject, amr: [] } };
  } catch (error) {
    if (!(error instanceof GoogleLoginError)) throw error;
    return {
      kind: 'error',
      error: error.code,
      errorDescription: error.message,
      statusCode: error.httpStatusCode,
    };
  }
}
