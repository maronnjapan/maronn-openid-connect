export enum GoogleLoginErrorCode {
  MissingCredential = 'missing_credential',
  CsrfTokenMissingInCookie = 'csrf_token_missing_in_cookie',
  CsrfTokenMissingInBody = 'csrf_token_missing_in_body',
  CsrfTokenMismatch = 'csrf_token_mismatch',

  InvalidIdToken = 'invalid_id_token',
  SigningKeyUnavailable = 'signing_key_unavailable',
  InvalidHostedDomain = 'invalid_hosted_domain',
  EmailNotVerified = 'email_not_verified',
  InvalidNonce = 'invalid_nonce',

  LoginNonceNotFound = 'login_nonce_not_found',
  LoginNonceExpired = 'login_nonce_expired',

  AccountNotLinked = 'account_not_linked',
}

export class GoogleLoginError extends Error {
  public readonly code: GoogleLoginErrorCode;

  constructor(code: GoogleLoginErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'GoogleLoginError';
    this.code = code;
  }

  get httpStatusCode(): number {
    switch (this.code) {
      case GoogleLoginErrorCode.MissingCredential:
      case GoogleLoginErrorCode.CsrfTokenMissingInCookie:
      case GoogleLoginErrorCode.CsrfTokenMissingInBody:
      case GoogleLoginErrorCode.CsrfTokenMismatch:
      case GoogleLoginErrorCode.InvalidNonce:
      case GoogleLoginErrorCode.LoginNonceNotFound:
      case GoogleLoginErrorCode.LoginNonceExpired:
        return 400;
      case GoogleLoginErrorCode.InvalidIdToken:
        return 401;
      case GoogleLoginErrorCode.InvalidHostedDomain:
      case GoogleLoginErrorCode.EmailNotVerified:
      case GoogleLoginErrorCode.AccountNotLinked:
        return 403;
      case GoogleLoginErrorCode.SigningKeyUnavailable:
        return 503;
    }
  }
}
