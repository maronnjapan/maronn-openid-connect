import type { JwkSet } from './jwks.js';

export type ClientKeyPurpose =
  | 'private_key_jwt'
  | 'request_object'
  | 'dpop'
  | 'self_signed_tls_client_auth'
  | (string & {});

export interface ClientKeyLookupHint {
  kid?: string;
}

export interface ClientKeyResolver {
  findClientKeys(clientId: string, purpose: ClientKeyPurpose, hint?: ClientKeyLookupHint): Promise<JwkSet>;
}

export interface ClientKeysByPurpose {
  private_key_jwt?: JwkSet;
  request_object?: JwkSet;
  dpop?: JwkSet;
  self_signed_tls_client_auth?: JwkSet;
  [purpose: string]: JwkSet | undefined;
}

export function createClientKeyResolver(
  lookup: (clientId: string) => ClientKeysByPurpose | undefined | Promise<ClientKeysByPurpose | undefined>,
): ClientKeyResolver {
  return {
    async findClientKeys(clientId, purpose) {
      const keys = await lookup(clientId);
      return { keys: [...(keys?.[purpose]?.keys ?? [])] };
    },
  };
}
