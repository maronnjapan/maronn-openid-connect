import { generateRandomString } from '../internal/index.js';
import { DeviceAuthorizationError } from './errors.js';
import { generateUniqueUserCode } from './user-code.js';
import {
  DEVICE_CODE_GRANT_TYPE,
  type DeviceAuthorizationRecord,
  type DeviceAuthorizationStore,
} from './store.js';

const DEVICE_CODE_BYTE_LENGTH = 32;

export const DEFAULT_DEVICE_CODE_EXPIRES_IN = 600;
export const DEFAULT_POLL_INTERVAL = 5;

export interface DeviceAuthorizationClient {
  clientId: string;
  grantTypes?: string[];
}

export interface DeviceAuthorizationResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

export function validateDeviceGrantAllowed(client: DeviceAuthorizationClient): void {
  const grantTypes = client.grantTypes ?? [];
  if (!grantTypes.includes(DEVICE_CODE_GRANT_TYPE)) {
    throw new DeviceAuthorizationError(
      'unauthorized_client',
      'The client is not authorized to use the device_code grant',
    );
  }
}

export interface DeviceAuthorizationScopeOptions {
  requireOpenIdScope?: boolean;
}

export function validateDeviceAuthorizationScope(
  scope: string | undefined,
  options: DeviceAuthorizationScopeOptions = {},
): string[] {
  const requireOpenIdScope = options.requireOpenIdScope ?? true;
  if (scope === undefined || scope.trim() === '') {
    if (!requireOpenIdScope) {
      throw new DeviceAuthorizationError(
        'invalid_scope',
        'Missing scope: this authorization server defines no default scope',
      );
    }
    throw new DeviceAuthorizationError(
      'invalid_request',
      'Missing required parameter: scope',
    );
  }
  const values = [...new Set(scope.trim().split(/\s+/).filter((value) => value.length > 0))];
  if (requireOpenIdScope && !values.includes('openid')) {
    throw new DeviceAuthorizationError(
      'invalid_scope',
      'The openid scope is required',
    );
  }
  return values;
}

export function applyOfflineAccessPolicy(
  scope: string[],
  options: { client: DeviceAuthorizationClient; refreshTokenFeatureEnabled: boolean },
): string[] {
  const clientAllowsRefresh = (options.client.grantTypes ?? []).includes('refresh_token');
  if (options.refreshTokenFeatureEnabled && clientAllowsRefresh) {
    return scope;
  }
  return scope.filter((value) => value !== 'offline_access');
}

export async function createDeviceAuthorizationRecord(options: {
  clientId: string;
  scope: string[];
  store: DeviceAuthorizationStore;
  expiresIn: number;
  interval: number;
  now?: Date;
}): Promise<DeviceAuthorizationRecord> {
  const { userCode, userCodeDisplay } = await generateUniqueUserCode(options.store);
  const createdAt = options.now ?? new Date();
  const record: DeviceAuthorizationRecord = {
    deviceCode: generateRandomString(DEVICE_CODE_BYTE_LENGTH),
    userCode,
    userCodeDisplay,
    clientId: options.clientId,
    scope: options.scope,
    status: 'pending',
    createdAt,
    expiresAt: new Date(createdAt.getTime() + options.expiresIn * 1000),
    interval: options.interval,
    lastPolledAt: null,
    csrfToken: null,
    bindingHash: null,
    loginAttempts: 0,
  };
  await options.store.save(record);
  return record;
}

export function buildDeviceAuthorizationResponse(
  record: DeviceAuthorizationRecord,
  issuer: string,
): DeviceAuthorizationResponse {
  const verificationUri = `${issuer}/device`;
  return {
    device_code: record.deviceCode,
    user_code: record.userCodeDisplay,
    verification_uri: verificationUri,
    verification_uri_complete: `${verificationUri}?user_code=${encodeURIComponent(record.userCodeDisplay)}`,
    expires_in: Math.round((record.expiresAt.getTime() - record.createdAt.getTime()) / 1000),
    interval: record.interval,
  };
}

export async function processDeviceAuthorizationRequest(input: {
  params: Record<string, string>;
  client: DeviceAuthorizationClient;
  issuer: string;
  expiresIn?: number;
  interval?: number;
  refreshTokenFeatureEnabled: boolean;
  store: DeviceAuthorizationStore;
  now?: Date;
  requireOpenIdScope?: boolean;
}): Promise<DeviceAuthorizationResponse> {
  validateDeviceGrantAllowed(input.client);

  const requestedScope = validateDeviceAuthorizationScope(input.params['scope'], {
    requireOpenIdScope: input.requireOpenIdScope,
  });
  const scope = applyOfflineAccessPolicy(requestedScope, {
    client: input.client,
    refreshTokenFeatureEnabled: input.refreshTokenFeatureEnabled,
  });

  const record = await createDeviceAuthorizationRecord({
    clientId: input.client.clientId,
    scope,
    store: input.store,
    expiresIn: input.expiresIn ?? DEFAULT_DEVICE_CODE_EXPIRES_IN,
    interval: input.interval ?? DEFAULT_POLL_INTERVAL,
    now: input.now,
  });

  return buildDeviceAuthorizationResponse(record, input.issuer);
}
