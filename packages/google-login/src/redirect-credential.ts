import { createHash, timingSafeEqual } from 'node:crypto';

import { GoogleLoginError, GoogleLoginErrorCode } from './errors.js';

export const GOOGLE_CREDENTIAL_PARAM = 'credential';
export const GOOGLE_CSRF_TOKEN_PARAM = 'g_csrf_token';
export const GOOGLE_CSRF_TOKEN_COOKIE = 'g_csrf_token';
export const GOOGLE_SELECT_BY_PARAM = 'select_by';

export type GoogleLoginParamsSource =
  | Record<string, unknown>
  | URLSearchParams
  | FormData;

export interface GoogleRedirectCredential {
  credential: string;
  csrfToken?: string;
  selectBy?: string;
}

export function readGoogleLoginParam(source: GoogleLoginParamsSource, name: string): string | undefined {
  const value =
    source instanceof URLSearchParams || source instanceof FormData
      ? source.get(name)
      : source[name];
  return typeof value === 'string' ? value : undefined;
}

export function parseGoogleRedirectCredential(source: GoogleLoginParamsSource): GoogleRedirectCredential {
  const credential = readGoogleLoginParam(source, GOOGLE_CREDENTIAL_PARAM);
  if (!credential) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.MissingCredential,
      'No credential in post body.',
    );
  }

  const result: GoogleRedirectCredential = { credential };

  const csrfToken = readGoogleLoginParam(source, GOOGLE_CSRF_TOKEN_PARAM);
  if (csrfToken) {
    result.csrfToken = csrfToken;
  }
  const selectBy = readGoogleLoginParam(source, GOOGLE_SELECT_BY_PARAM);
  if (selectBy) {
    result.selectBy = selectBy;
  }
  return result;
}

export function parseGoogleCsrfTokenCookie(cookieHeader: string | null | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() === GOOGLE_CSRF_TOKEN_COOKIE) {
      const value = trimmed.slice(eq + 1).trim();
      return value.length > 0 ? value : undefined;
    }
  }
  return undefined;
}

function constantTimeEqual(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a).digest();
  const digestB = createHash('sha256').update(b).digest();
  return timingSafeEqual(digestA, digestB);
}

export function validateGoogleCsrfToken(
  bodyToken: string | undefined,
  cookieToken: string | undefined,
): void {
  if (!cookieToken) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.CsrfTokenMissingInCookie,
      'No CSRF token in Cookie.',
    );
  }
  if (!bodyToken) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.CsrfTokenMissingInBody,
      'No CSRF token in post body.',
    );
  }
  if (!constantTimeEqual(bodyToken, cookieToken)) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.CsrfTokenMismatch,
      'Failed to verify double submit cookie.',
    );
  }
}
