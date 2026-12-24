export const DEFAULT_CLIENT_GRANT_TYPES: readonly string[] = ['authorization_code'];

export interface GrantTypeRegisteredClient {
  grantTypes?: string[];
}

export function clientAllowsGrantType(
  client: GrantTypeRegisteredClient,
  grantType: string,
): boolean {
  const allowedGrantTypes = client.grantTypes ?? DEFAULT_CLIENT_GRANT_TYPES;
  return allowedGrantTypes.includes(grantType);
}

export function clientAllowsRefreshTokenGrant(
  client: GrantTypeRegisteredClient,
): boolean {
  return clientAllowsGrantType(client, 'refresh_token');
}
