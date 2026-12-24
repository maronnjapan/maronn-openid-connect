import { generateRandomString } from '../internal/index.js';
import { DeviceAuthorizationError, DeviceVerificationError } from './errors.js';
import { normalizeUserCode } from './user-code.js';
import type {
  DeviceAuthorizationRecord,
  DeviceAuthorizationStore,
} from './store.js';

const VERIFICATION_SECRET_BYTE_LENGTH = 32;

export const INVALID_USER_CODE_MESSAGE = 'The code is invalid or has expired';

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  let binary = '';
  for (const byte of new Uint8Array(digest)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function findPendingRecordByUserCode(
  userCode: string,
  store: DeviceAuthorizationStore,
  now: Date = new Date(),
): Promise<DeviceAuthorizationRecord | null> {
  const normalized = normalizeUserCode(userCode);
  if (normalized === '') return null;
  const record = await store.findByUserCode(normalized);
  if (record === null) return null;
  if (record.status !== 'pending') return null;
  if (now.getTime() >= record.expiresAt.getTime()) return null;
  return record;
}

export async function issueVerificationBinding(
  record: DeviceAuthorizationRecord,
  store: DeviceAuthorizationStore,
): Promise<{ bindingSecret: string; csrfToken: string }> {
  const bindingSecret = generateRandomString(VERIFICATION_SECRET_BYTE_LENGTH);
  const csrfToken = generateRandomString(VERIFICATION_SECRET_BYTE_LENGTH);
  record.bindingHash = await sha256Base64Url(bindingSecret);
  record.csrfToken = csrfToken;
  await store.update(record);
  return { bindingSecret, csrfToken };
}

export async function validateVerificationBinding(
  record: DeviceAuthorizationRecord,
  bindingSecret: string | null | undefined,
): Promise<void> {
  if (record.bindingHash === null || !bindingSecret) {
    throw new DeviceVerificationError('Device verification binding is missing', 403);
  }
  const presented = await sha256Base64Url(bindingSecret);
  if (presented !== record.bindingHash) {
    throw new DeviceVerificationError('Device verification binding is invalid', 403);
  }
}

export function validateVerificationCsrfToken(
  record: DeviceAuthorizationRecord,
  csrfToken: string,
): void {
  if (record.csrfToken === null || csrfToken === '' || csrfToken !== record.csrfToken) {
    throw new DeviceVerificationError('CSRF token mismatch', 403);
  }
}

export async function recordDeviceLoginFailure(
  record: DeviceAuthorizationRecord,
  store: DeviceAuthorizationStore,
  maxLoginAttempts: number,
): Promise<{ canRetry: boolean; remainingAttempts: number }> {
  record.loginAttempts += 1;
  const canRetry = record.loginAttempts < maxLoginAttempts;
  if (!canRetry) {
    record.status = 'denied';
  }
  await store.update(record);
  return {
    canRetry,
    remainingAttempts: Math.max(0, maxLoginAttempts - record.loginAttempts),
  };
}

export async function approveDeviceAuthorization(input: {
  record: DeviceAuthorizationRecord;
  store: DeviceAuthorizationStore;
  csrfToken: string;
  subject: string;
  authTime: number;
}): Promise<DeviceAuthorizationRecord> {
  validateVerificationCsrfToken(input.record, input.csrfToken);
  assertPending(input.record);

  input.record.status = 'approved';
  input.record.subject = input.subject;
  input.record.authTime = input.authTime;
  input.record.approvedScope = [...input.record.scope];
  input.record.grantId = generateRandomString(VERIFICATION_SECRET_BYTE_LENGTH);
  // [^experimental.device-authorization-grant.verification.1]
  input.record.bindingHash = null;
  input.record.csrfToken = null;
  await input.store.update(input.record);
  return input.record;
}

export async function denyDeviceAuthorization(input: {
  record: DeviceAuthorizationRecord;
  store: DeviceAuthorizationStore;
  csrfToken: string;
}): Promise<DeviceAuthorizationRecord> {
  validateVerificationCsrfToken(input.record, input.csrfToken);
  assertPending(input.record);

  input.record.status = 'denied';
  input.record.bindingHash = null;
  input.record.csrfToken = null;
  await input.store.update(input.record);
  return input.record;
}

function assertPending(record: DeviceAuthorizationRecord): void {
  if (record.status !== 'pending') {
    throw new DeviceAuthorizationError(
      'invalid_grant',
      INVALID_USER_CODE_MESSAGE,
    );
  }
}
