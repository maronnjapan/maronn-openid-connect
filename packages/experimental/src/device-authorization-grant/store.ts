export const DEVICE_CODE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

export const USER_CODE_CHARSET = 'BCDFGHJKLMNPQRSTVWXZ';

export const USER_CODE_LENGTH = 8;

export const USER_CODE_GROUP_SIZE = 4;

export type DeviceAuthorizationStatus = 'pending' | 'approved' | 'denied';

export interface DeviceAuthorizationRecord {
  deviceCode: string;
  userCode: string;
  userCodeDisplay: string;
  clientId: string;
  scope: string[];
  status: DeviceAuthorizationStatus;
  createdAt: Date;
  expiresAt: Date;
  interval: number;
  lastPolledAt: Date | null;
  csrfToken: string | null;
  bindingHash: string | null;
  loginAttempts: number;
  subject?: string;
  authTime?: number;
  approvedScope?: string[];
  grantId?: string;
}

export interface DeviceAuthorizationStore {
  save(record: DeviceAuthorizationRecord): Promise<void>;
  findByDeviceCode(deviceCode: string): Promise<DeviceAuthorizationRecord | null>;
  findByUserCode(userCode: string): Promise<DeviceAuthorizationRecord | null>;
  update(record: DeviceAuthorizationRecord): Promise<void>;
  delete(deviceCode: string): Promise<void>;
  consume(deviceCode: string): Promise<DeviceAuthorizationRecord | null>;
}
