import type { ClientInfo } from '../../core';
import type { RegisteredClient } from '../../config';

export function frontchannelLogoutUriOf(client: ClientInfo): string | undefined {
  const { frontchannelLogoutUri, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  const value: unknown = frontchannelLogoutUri ?? registrationMetadata?.['frontchannel_logout_uri'];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

export function isOpenableFrontchannelLogoutUri(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  return url.protocol === 'https:' || url.protocol === 'http:';
}
