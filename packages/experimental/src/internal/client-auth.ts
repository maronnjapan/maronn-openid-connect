import type { ClientAuthMethod, TokenClientInfo } from './token-request.js';

export function selectRegisteredClientAuthMethods(
  client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>,
): ClientAuthMethod[] {
  const methods = client.tokenEndpointAuthMethods;
  if (methods === undefined) return ['client_secret_basic'];
  if (methods.includes('none') && methods.length > 1) {
    throw new Error('tokenEndpointAuthMethods must not list none together with another method');
  }
  return [...methods];
}

export function isPublicTokenClient(client: Pick<TokenClientInfo, 'tokenEndpointAuthMethods'>): boolean {
  return selectRegisteredClientAuthMethods(client).includes('none');
}
