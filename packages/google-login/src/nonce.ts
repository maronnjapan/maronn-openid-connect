import { GoogleLoginError, GoogleLoginErrorCode } from './errors.js';

const STORE_KEY_PREFIX = 'google_login_nonce:';

const NONCE_BYTE_LENGTH = 32;

function generateNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTE_LENGTH));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface GoogleLoginNonceRecord {
  transactionId: string;
  expiresAt: number;
}

export interface GoogleLoginNonceStore {
  get(key: string): Promise<GoogleLoginNonceRecord | null>;
  put(key: string, record: GoogleLoginNonceRecord, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface IssueGoogleLoginNonceOptions {
  transactionId: string;
  expiresAt: number;
  store: GoogleLoginNonceStore;
  now?: Date;
}

export async function issueGoogleLoginNonce(options: IssueGoogleLoginNonceOptions): Promise<string> {
  const now = (options.now ?? new Date()).getTime();
  const nonce = generateNonce();
  const remainingTtlMs = options.expiresAt - now;
  const ttlSeconds = Math.max(1, Math.ceil(remainingTtlMs / 1000));

  await options.store.put(
    `${STORE_KEY_PREFIX}${nonce}`,
    { transactionId: options.transactionId, expiresAt: options.expiresAt },
    ttlSeconds,
  );
  return nonce;
}

export async function consumeGoogleLoginNonce(
  nonce: string,
  store: GoogleLoginNonceStore,
  now?: Date,
): Promise<GoogleLoginNonceRecord> {
  const key = `${STORE_KEY_PREFIX}${nonce}`;
  const record = await store.get(key);
  if (!record) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.LoginNonceNotFound,
      'Google login attempt not found. The login page may have expired or the credential was already used.',
    );
  }

  // [^google-login.nonce.1]
  await store.delete(key);

  if (record.expiresAt <= (now ?? new Date()).getTime()) {
    throw new GoogleLoginError(
      GoogleLoginErrorCode.LoginNonceExpired,
      'Google login attempt has expired. Please start the authorization flow again.',
    );
  }
  return record;
}
