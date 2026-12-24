import { validateClientJwksUri, type ClientInfo } from '../../core/index.js';
import type { RegisteredClient } from '../../config.js';

export function backchannelLogoutUriOf(client: ClientInfo): string | undefined {
  const { backchannelLogoutUri, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  const value: unknown = backchannelLogoutUri ?? registrationMetadata?.['backchannel_logout_uri'];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function isAllowedBackchannelLogoutUri(uri: string, allowInsecure: boolean): boolean {
  try {
    validateClientJwksUri(uri, { allowInsecure });
    return true;
  } catch {
    return false;
  }
}
