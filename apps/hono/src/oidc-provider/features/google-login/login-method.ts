import type { AuthTransaction } from '../../core/index.js';
import { issueGoogleLoginNonce } from '@maronn-openid-connect/google-login';
import {
  buildGoogleSignInAttributes,
  type GoogleSignInAttributes,
} from '@maronn-openid-connect/google-login/sign-in';
import type { LoginMethod } from '../../endpoints/login/login-method.js';
import { contribute } from '../../endpoints/step.js';
import type { ProviderDependencies } from '../../dependencies.js';
import type { GoogleLoginConfig } from './config.js';

export const contribution = contribute({
  endpoint: 'login',
  step: 'describe-login-screen',
  feature: 'google-login',
  calls: ['buildGoogleSignIn'],
  consumes: ['transactionId'],
});

export const GOOGLE_LOGIN_ID = 'google';

export async function buildGoogleSignIn(
  deps: Pick<ProviderDependencies, 'config' | 'googleLoginNonceStore'>,
  transactionId: string,
  transaction: AuthTransaction,
): Promise<GoogleSignInAttributes | undefined> {
  const config = deps.config;
  const googleLogin: GoogleLoginConfig | undefined = config.googleLogin;
  if (!googleLogin) return undefined;
  const nonce = await issueGoogleLoginNonce({
    transactionId,
    expiresAt: transaction.expiresAt,
    store: deps.googleLoginNonceStore,
  });
  return buildGoogleSignInAttributes({
    clientId: googleLogin.clientId,
    loginUri: new URL('/login/google', config.issuer).toString(),
    nonce,
    loginHint: transaction.loginHint,
    hostedDomain: typeof googleLogin.hostedDomain === 'string' ? googleLogin.hostedDomain : undefined,
  });
}

export function createGoogleLoginMethod(): LoginMethod<GoogleSignInAttributes> {
  return {
    id: GOOGLE_LOGIN_ID,
    describe(deps, { transactionId, transaction }) {
      return buildGoogleSignIn(deps, transactionId, transaction);
    },
  };
}

export const googleLoginMethod = createGoogleLoginMethod();
