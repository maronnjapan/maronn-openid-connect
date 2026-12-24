import { GoogleLoginError, GoogleLoginErrorCode } from './errors.js';
import { verifyGoogleIdToken } from './id-token.js';
import type { GoogleIdTokenPayload, GoogleIdTokenVerifier } from './id-token.js';
import { consumeGoogleLoginNonce } from './nonce.js';
import type { GoogleLoginNonceStore } from './nonce.js';
import {
  parseGoogleCsrfTokenCookie,
  parseGoogleRedirectCredential,
  validateGoogleCsrfToken,
} from './redirect-credential.js';
import type { GoogleLoginParamsSource } from './redirect-credential.js';

export interface GoogleLoginRedirectContext {
  params: GoogleLoginParamsSource;
  cookieHeader: string | null | undefined;
  clientId: string | readonly string[];
  nonceStore: GoogleLoginNonceStore;
  verifier?: GoogleIdTokenVerifier;
  hostedDomain?: string | readonly string[];
  requireVerifiedEmail?: boolean;
  now?: Date;
}

export interface GoogleLoginRedirectResult {
  transactionId: string;
  account: GoogleIdTokenPayload;
  selectBy?: string;
}

export async function handleGoogleLoginRedirect(
  context: GoogleLoginRedirectContext,
): Promise<GoogleLoginRedirectResult> {
  const cookieToken = parseGoogleCsrfTokenCookie(context.cookieHeader);
  const credential = parseGoogleRedirectCredential(context.params);
  validateGoogleCsrfToken(credential.csrfToken, cookieToken);

  const account = await verifyGoogleIdToken(credential.credential, {
    clientId: context.clientId,
    verifier: context.verifier,
    hostedDomain: context.hostedDomain,
    requireVerifiedEmail: context.requireVerifiedEmail,
  });

  const nonce = account.nonce;
  if (typeof nonce !== 'string' || nonce.length === 0) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.InvalidNonce,
      'ID token does not carry the nonce issued for this login page',
    );
  }
  const record = await consumeGoogleLoginNonce(nonce, context.nonceStore, context.now);

  const result: GoogleLoginRedirectResult = {
    transactionId: record.transactionId,
    account,
  };
  if (credential.selectBy !== undefined) {
    result.selectBy = credential.selectBy;
  }
  return result;
}
