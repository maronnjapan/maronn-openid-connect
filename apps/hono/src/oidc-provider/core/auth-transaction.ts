import { AuthorizationError, AuthorizationErrorCode } from './authorization-request';
import type { ValidatedAuthorizationRequest } from './authorization-request';
import { sha256, timingSafeEqual } from './crypto-utils';
import { splitScope } from './scope';
import type { ClaimsParameter } from './userinfo';

export interface SessionInfo {
  subject: string;
  authTime: number;
  sessionId?: string;
}

export interface SessionResolver<TInput, TSession extends SessionInfo = SessionInfo> {
  resolve(input: TInput): Promise<TSession | null>;
}

export interface ConsentResolver {
  hasConsent(subject: string, clientId: string, scopes: string[]): Promise<boolean>;
  recordConsent?(subject: string, clientId: string, scopes: string[]): Promise<void>;
  revokeConsent?(subject: string, clientId: string): Promise<void>;
}

export enum AuthTransactionErrorCode {
  TransactionNotFound = 'transaction_not_found',
  TransactionExpired = 'transaction_expired',
  InvalidCsrfToken = 'invalid_csrf_token',
  MaxAttemptsExceeded = 'max_attempts_exceeded',
  InvalidTransactionBinding = 'invalid_transaction_binding',
}

export class AuthTransactionError extends Error {
  public readonly code: AuthTransactionErrorCode;

  constructor(code: AuthTransactionErrorCode, message: string) {
    super(message);
    this.name = 'AuthTransactionError';
    this.code = code;
  }

  get httpStatusCode(): number {
    switch (this.code) {
      case AuthTransactionErrorCode.TransactionNotFound:
        return 400;
      case AuthTransactionErrorCode.TransactionExpired:
        return 400;
      case AuthTransactionErrorCode.InvalidCsrfToken:
        return 403;
      case AuthTransactionErrorCode.MaxAttemptsExceeded:
        return 429;
      case AuthTransactionErrorCode.InvalidTransactionBinding:
        return 400;
    }
  }
}

export interface AuthTransaction {
  clientId: string;
  redirectUri: string;
  redirectUriExplicit: boolean;
  responseType: string;
  scope: string;
  state?: string;

  nonce?: string;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  prompt?: string;
  maxAge?: number;
  acrValues?: string;
  loginHint?: string;
  uiLocales?: string;
  claimsLocales?: string;
  idTokenHint?: string;
  audience?: string[];
  claims?: ClaimsParameter;

  csrfToken: string;
  createdAt: number;
  expiresAt: number;
  failedAttempts: number;
  bindingHash?: string;
}

export interface AuthTransactionStore {
  get(key: string): Promise<AuthTransaction | null>;
  put(key: string, transaction: AuthTransaction, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface AuthorizationResponseParams {
  redirectUri: string;
  redirectUriExplicit: boolean;
  state?: string;
  clientId: string;
  scope: string[];
  nonce?: string;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256';
  audience?: string[];
  acrValues?: string;
  claims?: ClaimsParameter;
  transactionId?: string;
}

export interface LoginFailureResult {
  canRetry: boolean;
  failedAttempts: number;
  maxAttempts: number;
}

const DEFAULT_TTL_MS = 600_000;

const DEFAULT_MAX_ATTEMPTS = 5;

const STORE_KEY_PREFIX = 'auth_txn:';

export function validateTransactionId(
  transactionId: string | undefined,
  references: readonly unknown[],
): asserts transactionId is string {
  if (!transactionId || references.length === 0 || references.some(
    (reference) => reference !== transactionId,
  )) {
    throw new AuthTransactionError(
      AuthTransactionErrorCode.InvalidTransactionBinding,
      'Invalid authorization transaction.',
    );
  }
}

export function getTransactionIdFromUrl(url: string): string | undefined {
  const values = new URL(url).searchParams.getAll('transaction_id');
  return values.length === 1 ? values[0] || undefined : undefined;
}

export function buildTransactionPath(path: string, transactionId: string): string {
  return path + '?' + new URLSearchParams({ transaction_id: transactionId }).toString();
}

export interface CreateAuthTransactionOptions {
  ttlMs?: number;
  bindingHash?: string;
}

export function createAuthTransaction(
  validatedRequest: ValidatedAuthorizationRequest,
  csrfToken: string,
  options: CreateAuthTransactionOptions = {}
): AuthTransaction {
  return buildAuthTransaction(validatedRequest, {
    csrfToken,
    ttlMs: options.ttlMs ?? DEFAULT_TTL_MS,
    now: Date.now(),
    bindingHash: options.bindingHash,
  });
}

export async function getAuthTransaction(
  txnId: string,
  store: Pick<AuthTransactionStore, 'get'>
): Promise<AuthTransaction> {
  const key = `${STORE_KEY_PREFIX}${txnId}`;
  const transaction = await store.get(key);

  if (!transaction) {
    throw new AuthTransactionError(
      AuthTransactionErrorCode.TransactionNotFound,
      'Auth transaction not found. The session may have expired.'
    );
  }

  validateAuthTransactionExpiration(transaction.expiresAt, Date.now());

  return transaction;
}

export function validateCsrfToken(
  transaction: Pick<AuthTransaction, 'csrfToken'>,
  csrfToken: string
): void {
  if (!csrfToken || csrfToken !== transaction.csrfToken) {
    throw new AuthTransactionError(
      AuthTransactionErrorCode.InvalidCsrfToken,
      'Invalid CSRF token.'
    );
  }
}

export async function computeTransactionBindingHash(bindingSecret: string): Promise<string> {
  return sha256(bindingSecret);
}

export async function validateTransactionBinding(
  transaction: Pick<AuthTransaction, 'bindingHash'>,
  presentedBindingSecret: string | undefined,
): Promise<void> {
  if (transaction.bindingHash === undefined || !presentedBindingSecret) {
    throw new AuthTransactionError(
      AuthTransactionErrorCode.InvalidTransactionBinding,
      'This authorization transaction was not started by this browser.',
    );
  }

  const presentedHash = await computeTransactionBindingHash(presentedBindingSecret);
  if (!(await timingSafeEqual(presentedHash, transaction.bindingHash))) {
    throw new AuthTransactionError(
      AuthTransactionErrorCode.InvalidTransactionBinding,
      'This authorization transaction was not started by this browser.',
    );
  }
}

export async function handleLoginFailure(
  txnId: string,
  transaction: AuthTransaction,
  store: Pick<AuthTransactionStore, 'put' | 'delete'>,
  maxAttempts: number = DEFAULT_MAX_ATTEMPTS
): Promise<LoginFailureResult> {
  const key = `${STORE_KEY_PREFIX}${txnId}`;
  const result = evaluateLoginFailure(transaction.failedAttempts, maxAttempts);
  transaction.failedAttempts = result.failedAttempts;

  if (!result.canRetry) {
    await store.delete(key);
    return result;
  }

  const remainingTtlSeconds = computeAuthTransactionTtlSeconds(transaction.expiresAt, Date.now());
  await store.put(key, transaction, remainingTtlSeconds);

  return result;
}

export async function resolvePromptNoneSession<TInput, TSession extends SessionInfo = SessionInfo>(
  transaction: Pick<AuthTransaction, 'redirectUri' | 'state'>,
  sessionResolver: SessionResolver<TInput, TSession>,
  input: TInput,
): Promise<TSession> {
  return requirePromptNoneSession(
    await sessionResolver.resolve(input),
    transaction.redirectUri,
    transaction.state,
  );
}

export function validatePromptNoneIdTokenHint(
  transaction: Pick<AuthTransaction, 'redirectUri' | 'state'>,
  session: Pick<SessionInfo, 'subject'>,
  verifiedHintSubject: string | undefined,
): void {
  if (verifiedHintSubject !== undefined && verifiedHintSubject !== session.subject) {
    throw new AuthorizationError(
      AuthorizationErrorCode.LoginRequired,
      'id_token_hint subject does not match the active session.',
      transaction.redirectUri,
      transaction.state,
    );
  }
}

export async function validatePromptNoneConsent(
  transaction: Pick<AuthTransaction, 'redirectUri' | 'state' | 'clientId' | 'scope'>,
  session: Pick<SessionInfo, 'subject'>,
  consentResolver?: ConsentResolver,
): Promise<void> {
  if (!consentResolver) return;

  const scopes = splitScope(transaction.scope);
  const hasConsent = await consentResolver.hasConsent(
    session.subject,
    transaction.clientId,
    scopes,
  );
  validatePromptNoneConsentGranted(hasConsent, transaction.redirectUri, transaction.state);
}

export function requiresReauthentication(
  maxAge: number,
  authTime: number,
  now: number = Math.floor(Date.now() / 1000),
): boolean {
  // [^core.auth-transaction.1]
  if (maxAge <= 0) return true;
  return now - authTime > maxAge;
}

export async function completeAuthTransaction(
  txnId: string,
  transaction: AuthTransaction,
  store: Pick<AuthTransactionStore, 'delete'>
): Promise<AuthorizationResponseParams> {
  const key = `${STORE_KEY_PREFIX}${txnId}`;

  // [^core.auth-transaction.2]
  await store.delete(key);

  return { ...buildAuthorizationResponseParams(transaction), transactionId: txnId };
}

export function validateAuthTransactionExpiration(expiresAt: number, now: number): void {
  if (expiresAt <= now) {
    throw new AuthTransactionError(
      AuthTransactionErrorCode.TransactionExpired,
      'Auth transaction has expired. Please start the authorization flow again.'
    );
  }
}

export function evaluateLoginFailure(
  failedAttempts: number,
  maxAttempts: number = DEFAULT_MAX_ATTEMPTS,
): LoginFailureResult {
  const nextAttempts = failedAttempts + 1;
  return {
    canRetry: !(nextAttempts >= maxAttempts),
    failedAttempts: nextAttempts,
    maxAttempts,
  };
}

export function buildAuthorizationResponseParams(
  transaction: Pick<AuthTransaction,
    'redirectUri' | 'redirectUriExplicit' | 'clientId' | 'scope' | 'state' |
    'codeChallenge' | 'codeChallengeMethod' | 'nonce' | 'audience' | 'acrValues' | 'claims'>,
): AuthorizationResponseParams {
  const result: AuthorizationResponseParams = {
    redirectUri: transaction.redirectUri,
    redirectUriExplicit: transaction.redirectUriExplicit,
    clientId: transaction.clientId,
    scope: transaction.scope.split(' '),
  };

  if (transaction.state !== undefined) {
    result.state = transaction.state;
  }
  if (transaction.codeChallenge !== undefined) {
    result.codeChallenge = transaction.codeChallenge;
  }
  if (transaction.codeChallengeMethod !== undefined) {
    result.codeChallengeMethod = transaction.codeChallengeMethod;
  }
  if (transaction.nonce !== undefined) {
    result.nonce = transaction.nonce;
  }
  if (transaction.audience !== undefined) {
    result.audience = transaction.audience;
  }
  if (transaction.acrValues !== undefined) {
    result.acrValues = transaction.acrValues;
  }
  if (transaction.claims !== undefined) {
    result.claims = transaction.claims;
  }

  return result;
}

export function buildAuthTransaction(
  validatedRequest: ValidatedAuthorizationRequest,
  options: {
    csrfToken: string;
    ttlMs: number;
    now: number;
    bindingHash?: string;
  },
): AuthTransaction {
  const { csrfToken, ttlMs, now } = options;

  const transaction: AuthTransaction = {
    clientId: validatedRequest.clientId,
    redirectUri: validatedRequest.redirectUri,
    redirectUriExplicit: validatedRequest.redirectUriExplicit,
    responseType: validatedRequest.responseType,
    scope: validatedRequest.scope.join(' '),
    csrfToken,
    createdAt: now,
    expiresAt: now + ttlMs,
    failedAttempts: 0,
  };

  // [^core.auth-transaction.3]
  if (validatedRequest.state !== undefined) {
    transaction.state = validatedRequest.state;
  }
  if (validatedRequest.nonce !== undefined) {
    transaction.nonce = validatedRequest.nonce;
  }
  if (validatedRequest.codeChallenge !== undefined) {
    transaction.codeChallenge = validatedRequest.codeChallenge;
  }
  if (validatedRequest.codeChallengeMethod !== undefined) {
    transaction.codeChallengeMethod = validatedRequest.codeChallengeMethod;
  }
  if (validatedRequest.prompt !== undefined) {
    transaction.prompt = validatedRequest.prompt.join(' ');
  }
  if (validatedRequest.maxAge !== undefined) {
    transaction.maxAge = validatedRequest.maxAge;
  }
  if (validatedRequest.acrValues !== undefined) {
    transaction.acrValues = validatedRequest.acrValues;
  }
  if (validatedRequest.loginHint !== undefined) {
    transaction.loginHint = validatedRequest.loginHint;
  }
  // [^core.auth-transaction.4]
  if (validatedRequest.uiLocales !== undefined) {
    transaction.uiLocales = validatedRequest.uiLocales;
  }
  if (validatedRequest.claimsLocales !== undefined) {
    transaction.claimsLocales = validatedRequest.claimsLocales;
  }
  if (validatedRequest.idTokenHint !== undefined) {
    transaction.idTokenHint = validatedRequest.idTokenHint;
  }
  if (validatedRequest.audience !== undefined) {
    transaction.audience = validatedRequest.audience;
  }
  if (validatedRequest.claims !== undefined) {
    transaction.claims = validatedRequest.claims;
  }
  // [^core.auth-transaction.5]
  if (options.bindingHash !== undefined) {
    transaction.bindingHash = options.bindingHash;
  }

  return transaction;
}

export function computeAuthTransactionTtlSeconds(expiresAt: number, now: number): number {
  return Math.max(1, Math.ceil((expiresAt - now) / 1000));
}

export function requirePromptNoneSession<T>(
  session: T | null | undefined,
  redirectUri: string,
  state?: string,
): T {
  if (!session) {
    throw new AuthorizationError(
      AuthorizationErrorCode.LoginRequired,
      'No active session found. Silent authentication failed.',
      redirectUri,
      state
    );
  }
  return session;
}

export function validatePromptNoneConsentGranted(
  hasConsent: boolean,
  redirectUri: string,
  state?: string,
): void {
  if (!hasConsent) {
    throw new AuthorizationError(
      AuthorizationErrorCode.ConsentRequired,
      'Consent has not been granted. Silent authentication cannot show consent UI.',
      redirectUri,
      state,
    );
  }
}
