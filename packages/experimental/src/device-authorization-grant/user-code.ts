import {
  USER_CODE_CHARSET,
  USER_CODE_GROUP_SIZE,
  USER_CODE_LENGTH,
  type DeviceAuthorizationStore,
} from './store.js';

export function generateUserCode(): string {
  const charset = USER_CODE_CHARSET;
  // [^experimental.device-authorization-grant.user-code.1]
  const limit = 256 - (256 % charset.length);
  let code = '';
  const buffer = new Uint8Array(1);
  while (code.length < USER_CODE_LENGTH) {
    crypto.getRandomValues(buffer);
    const byte = buffer[0] as number;
    if (byte >= limit) continue;
    code += charset[byte % charset.length];
  }
  return formatUserCode(code);
}

export function formatUserCode(normalized: string): string {
  const groups: string[] = [];
  for (let i = 0; i < normalized.length; i += USER_CODE_GROUP_SIZE) {
    groups.push(normalized.slice(i, i + USER_CODE_GROUP_SIZE));
  }
  return groups.join('-');
}

export function normalizeUserCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s　-]/g, '');
}

export async function generateUniqueUserCode(
  store: DeviceAuthorizationStore,
  maxAttempts = 5,
): Promise<{ userCode: string; userCodeDisplay: string }> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const userCodeDisplay = generateUserCode();
    const userCode = normalizeUserCode(userCodeDisplay);
    const existing = await store.findByUserCode(userCode);
    if (existing === null) {
      return { userCode, userCodeDisplay };
    }
  }
  // [^experimental.device-authorization-grant.user-code.2]
  throw new Error(
    `Failed to generate a unique user_code after ${maxAttempts} attempts`,
  );
}
