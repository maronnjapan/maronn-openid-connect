import { DeviceAuthorizationError } from './errors.js';
import {
  DEVICE_CODE_GRANT_TYPE,
  type DeviceAuthorizationRecord,
  type DeviceAuthorizationStore,
} from './store.js';

export const SLOW_DOWN_INTERVAL_INCREMENT = 5;

const INVALID_DEVICE_CODE_MESSAGE =
  'The device_code is invalid, expired, or was issued to another client';

export interface DeviceCodeGrantClient {
  clientId: string;
  grantTypes?: string[];
}

export interface DeviceCodeGrantResult {
  subject: string;
  clientId: string;
  scope: string[];
  authTime: number;
  amr?: string[];
  grantId: string;
}

export function validateDeviceCodeGrantAllowed(client: DeviceCodeGrantClient): void {
  if (!(client.grantTypes ?? []).includes(DEVICE_CODE_GRANT_TYPE)) {
    throw new DeviceAuthorizationError(
      'unauthorized_client',
      'The client is not authorized to use the device_code grant',
    );
  }
}

export async function resolveDeviceCodeRecord(
  params: Record<string, string>,
  client: DeviceCodeGrantClient,
  store: DeviceAuthorizationStore,
): Promise<DeviceAuthorizationRecord> {
  const deviceCode = params['device_code'];
  if (deviceCode === undefined || deviceCode === '') {
    throw new DeviceAuthorizationError(
      'invalid_request',
      'Missing required parameter: device_code',
    );
  }
  const record = await store.findByDeviceCode(deviceCode);
  if (record === null || record.clientId !== client.clientId) {
    throw new DeviceAuthorizationError('invalid_grant', INVALID_DEVICE_CODE_MESSAGE);
  }
  return record;
}

export async function evaluateDeviceCodeState(
  record: DeviceAuthorizationRecord,
  store: DeviceAuthorizationStore,
  now: Date = new Date(),
): Promise<DeviceCodeGrantResult> {
  if (now.getTime() >= record.expiresAt.getTime()) {
    await store.delete(record.deviceCode);
    throw new DeviceAuthorizationError(
      'expired_token',
      'The device_code has expired. Start a new device authorization request.',
    );
  }

  if (
    record.lastPolledAt !== null &&
    now.getTime() - record.lastPolledAt.getTime() < record.interval * 1000
  ) {
    // [^experimental.device-authorization-grant.device-code-grant.1]
    record.interval += SLOW_DOWN_INTERVAL_INCREMENT;
    record.lastPolledAt = now;
    await store.update(record);
    throw new DeviceAuthorizationError(
      'slow_down',
      'Polling too frequently. Increase the interval by 5 seconds.',
    );
  }

  if (record.status === 'pending') {
    record.lastPolledAt = now;
    await store.update(record);
    throw new DeviceAuthorizationError(
      'authorization_pending',
      'The authorization request is still pending',
    );
  }

  if (record.status === 'denied') {
    await store.delete(record.deviceCode);
    throw new DeviceAuthorizationError(
      'access_denied',
      'The end-user denied the authorization request',
    );
  }

  // [^experimental.device-authorization-grant.device-code-grant.2]
  const consumed = await store.consume(record.deviceCode);
  if (
    consumed === null ||
    consumed.status !== 'approved' ||
    consumed.subject === undefined ||
    consumed.authTime === undefined ||
    consumed.grantId === undefined
  ) {
    throw new DeviceAuthorizationError('invalid_grant', INVALID_DEVICE_CODE_MESSAGE);
  }

  return {
    subject: consumed.subject,
    clientId: consumed.clientId,
    scope: consumed.approvedScope ?? consumed.scope,
    authTime: consumed.authTime,
    amr: consumed.amr,
    grantId: consumed.grantId,
  };
}

export async function processDeviceCodeGrant(input: {
  params: Record<string, string>;
  client: DeviceCodeGrantClient;
  store: DeviceAuthorizationStore;
  now?: Date;
}): Promise<DeviceCodeGrantResult> {
  validateDeviceCodeGrantAllowed(input.client);
  const record = await resolveDeviceCodeRecord(input.params, input.client, input.store);
  return evaluateDeviceCodeState(record, input.store, input.now);
}
