export { GoogleLoginError, GoogleLoginErrorCode } from './errors.js';

export {
  issueGoogleLoginNonce,
  consumeGoogleLoginNonce,
} from './nonce.js';

export type {
  GoogleLoginNonceRecord,
  GoogleLoginNonceStore,
  IssueGoogleLoginNonceOptions,
} from './nonce.js';

export {
  parseGoogleRedirectCredential,
  parseGoogleCsrfTokenCookie,
  validateGoogleCsrfToken,
  readGoogleLoginParam,
  GOOGLE_CREDENTIAL_PARAM,
  GOOGLE_CSRF_TOKEN_PARAM,
  GOOGLE_CSRF_TOKEN_COOKIE,
  GOOGLE_SELECT_BY_PARAM,
} from './redirect-credential.js';

export type {
  GoogleLoginParamsSource,
  GoogleRedirectCredential,
} from './redirect-credential.js';

export {
  verifyGoogleIdToken,
  createGoogleIdTokenVerifier,
  getDefaultGoogleIdTokenVerifier,
  validateGoogleHostedDomain,
  validateGoogleEmailVerified,
  validateGoogleIdTokenNonce,
} from './id-token.js';

export type {
  GoogleIdTokenPayload,
  GoogleIdTokenVerifier,
  GoogleIdTokenVerifierOptions,
  VerifyGoogleIdTokenOptions,
} from './id-token.js';

export {
  resolveGoogleLoginSubject,
} from './account-resolver.js';

export type {
  GoogleAccountResolver,
} from './account-resolver.js';

export {
  handleGoogleLoginRedirect,
} from './login-redirect.js';

export type {
  GoogleLoginRedirectContext,
  GoogleLoginRedirectResult,
} from './login-redirect.js';
