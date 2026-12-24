import { gaxios, OAuth2Client } from 'google-auth-library';
import type { OAuth2ClientOptions, TokenPayload } from 'google-auth-library';

import { GoogleLoginError, GoogleLoginErrorCode } from './errors.js';

export type GoogleIdTokenPayload = TokenPayload;

export interface GoogleIdTokenVerifier {
  verify(idToken: string, clientId: string | readonly string[]): Promise<GoogleIdTokenPayload>;
}

export interface GoogleIdTokenVerifierOptions {
  client?: OAuth2Client;
  clientOptions?: OAuth2ClientOptions;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function normalizeList(value: string | readonly string[], label: string): string[] {
  const list = typeof value === 'string' ? [value] : [...value];
  if (list.length === 0 || !list.every(isNonEmptyString)) {
    throw new TypeError(`${label} must be a non-empty string or a non-empty array of non-empty strings`);
  }
  return list;
}

function toGoogleLoginError(error: unknown): GoogleLoginError {
  const message = error instanceof Error ? error.message : String(error);
  if (
    error instanceof gaxios.GaxiosError ||
    message.startsWith('Failed to retrieve verification certificates')
  ) {
    return new GoogleLoginError(GoogleLoginErrorCode.SigningKeyUnavailable, message, { cause: error });
  }
  return new GoogleLoginError(GoogleLoginErrorCode.InvalidIdToken, message, { cause: error });
}

export function createGoogleIdTokenVerifier(
  options: GoogleIdTokenVerifierOptions = {},
): GoogleIdTokenVerifier {
  const client = options.client ?? new OAuth2Client(options.clientOptions);

  return {
    async verify(idToken, clientId) {
      const audience = normalizeList(clientId, 'clientId');
      if (!isNonEmptyString(idToken)) {
        throw new GoogleLoginError(GoogleLoginErrorCode.InvalidIdToken, 'ID token is empty');
      }

      let payload: TokenPayload | undefined;
      try {
        const ticket = await client.verifyIdToken({ idToken, audience });
        payload = ticket.getPayload();
      } catch (error) {
        throw toGoogleLoginError(error);
      }
      if (payload === undefined) {
        throw new GoogleLoginError(GoogleLoginErrorCode.InvalidIdToken, 'ID token has no payload');
      }
      return payload;
    },
  };
}

let defaultVerifier: GoogleIdTokenVerifier | undefined;

export function getDefaultGoogleIdTokenVerifier(): GoogleIdTokenVerifier {
  defaultVerifier ??= createGoogleIdTokenVerifier();
  return defaultVerifier;
}

export function validateGoogleHostedDomain(
  payload: GoogleIdTokenPayload,
  hostedDomain?: string | readonly string[],
): void {
  if (hostedDomain === undefined) return;
  const allowed = normalizeList(hostedDomain, 'hostedDomain');
  if (!isNonEmptyString(payload.hd) || !allowed.includes(payload.hd)) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.InvalidHostedDomain,
      'ID token hd does not match the allowed hosted domain',
    );
  }
}

export function validateGoogleEmailVerified(payload: GoogleIdTokenPayload): void {
  if (payload.email_verified !== true) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.EmailNotVerified,
      'ID token email is not verified',
    );
  }
}

export function validateGoogleIdTokenNonce(payload: GoogleIdTokenPayload, expectedNonce?: string): void {
  if (expectedNonce === undefined) return;
  if (!isNonEmptyString(payload.nonce) || payload.nonce !== expectedNonce) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.InvalidNonce,
      'ID token nonce does not match the expected value',
    );
  }
}

export interface VerifyGoogleIdTokenOptions {
  clientId: string | readonly string[];
  verifier?: GoogleIdTokenVerifier;
  hostedDomain?: string | readonly string[];
  requireVerifiedEmail?: boolean;
  expectedNonce?: string;
}

export async function verifyGoogleIdToken(
  idToken: string,
  options: VerifyGoogleIdTokenOptions,
): Promise<GoogleIdTokenPayload> {
  const verifier = options.verifier ?? getDefaultGoogleIdTokenVerifier();
  const payload = await verifier.verify(idToken, options.clientId);

  validateGoogleHostedDomain(payload, options.hostedDomain);
  if (options.requireVerifiedEmail) {
    validateGoogleEmailVerified(payload);
  }
  validateGoogleIdTokenNonce(payload, options.expectedNonce);

  return payload;
}
