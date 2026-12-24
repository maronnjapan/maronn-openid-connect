import { GoogleLoginError, GoogleLoginErrorCode } from './errors.js';
import type { GoogleIdTokenPayload } from './id-token.js';

export interface GoogleAccountResolver {
  resolveSubject(account: GoogleIdTokenPayload): Promise<string | null>;
}

export async function resolveGoogleLoginSubject(
  account: GoogleIdTokenPayload,
  resolver: GoogleAccountResolver,
): Promise<string> {
  const subject = await resolver.resolveSubject(account);
  if (subject === null || subject === '') {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.AccountNotLinked,
      'This Google account is not linked to a user of this provider.',
    );
  }
  return subject;
}
