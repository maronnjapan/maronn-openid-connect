import type { ClientInfo } from '../../core/index.js';
import type { RegisteredClient } from '../../config.js';

export function postLogoutRedirectUrisOf(client: ClientInfo): readonly string[] {
  const { postLogoutRedirectUris, registrationMetadata } = client as RegisteredClient & {
    registrationMetadata?: Readonly<Record<string, unknown>>;
  };
  const value: unknown = postLogoutRedirectUris ?? registrationMetadata?.['post_logout_redirect_uris'];
  return Array.isArray(value) ? value.filter((uri): uri is string => typeof uri === 'string') : [];
}
