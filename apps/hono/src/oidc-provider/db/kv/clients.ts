import {
  hashClientSecret,
  isPublicTokenClient,
  selectRegisteredClientAuthMethods,
  type ClientKeyPurpose,
  type ClientKeyResolver,
  type ClientResolver,
  type Jwk,
  type JwkSet,
  type TokenClientResolver,
} from '../../core/index.js';
import { assertClientJwksUriRegistration } from '../../client-jwks-uri.js';
import type { ClientRegistration, RegisteredClient } from '../../config.js';
import { readRecord, writeRecord, type KvDatabase } from './database.js';
import { keys, type ClientAuthRecord, type ClientJwksRecord, type ClientRecord } from './keys.js';

export function createClientResolver(db: KvDatabase): ClientResolver & TokenClientResolver {
  return {
    async findClient(clientId: string): Promise<RegisteredClient | null> {
      const client = await readRecord<ClientRecord>(db, keys.client(clientId));
      if (!client || client.is_deleted) return null;
      const registered: RegisteredClient = {
        ...client.payload,
        clientId,
        clientType: client.client_type === 'public' ? 'public' : 'confidential',
        redirectUris: client.redirect_uris,
      };
      if (client.grant_types.length > 0) registered.grantTypes = client.grant_types;
      if (client.scopes.length > 0) registered.scope = client.scopes;
      if (client.response_types.length > 0) registered.responseTypes = client.response_types;
      if (client.jwks_uri !== null) registered.jwksUri = client.jwks_uri;
      if (client.request_object_signing_alg !== null) {
        registered.requestObjectSigningAlg = client.request_object_signing_alg;
      }
      if (client.token_endpoint_auth_signing_alg !== null) {
        registered.tokenEndpointAuthSigningAlg = client.token_endpoint_auth_signing_alg;
      }
      if (client.request_uris.length > 0) registered.requestUris = client.request_uris;
      if (client.name !== null) registered.clientName = client.name;
      if (client.logo_uri !== null) registered.logoUri = client.logo_uri;
      if (client.policy_uri !== null) registered.policyUri = client.policy_uri;
      if (client.tos_uri !== null) registered.tosUri = client.tos_uri;
      if (client.client_uri !== null) registered.clientUri = client.client_uri;
      if (registered.clientType === 'public') {
        registered.tokenEndpointAuthMethods = ['none'];
      } else if (client.client_auths.length > 0) {
        registered.tokenEndpointAuthMethods = client.client_auths.map((auth) => auth.client_auth_type);
        const secretAuths = client.client_auths.filter((auth) => 'secret' in auth);
        if (secretAuths[0]) {
          const secret = secretAuths[0].secret;
          if (secretAuths.some((auth) => auth.secret !== secret)) {
            throw new Error('Client ' + clientId + ' has client_auths entries with different secrets');
          }
          registered.clientSecretHash = secret;
        }
      }
      return registered;
    },
  };
}

export function createClientKeyResolver(db: KvDatabase): ClientKeyResolver {
  return {
    async findClientKeys(clientId: string, purpose: ClientKeyPurpose): Promise<JwkSet> {
      const client = await readRecord<ClientRecord>(db, keys.client(clientId));
      if (!client || client.is_deleted) return { keys: [] };
      const record = await readRecord<ClientJwksRecord>(db, keys.clientJwks(clientId, purpose));
      return { keys: [...((record?.keys ?? []) as unknown as Jwk[])] };
    },
  };
}

export async function registerClient(db: KvDatabase, client: ClientRegistration): Promise<void> {
  assertClientJwksUriRegistration(client);
  const clientType = client.clientType ?? (isPublicTokenClient(client) ? 'public' : 'confidential');
  const secretHash =
    client.clientSecretHash ??
    (client.clientSecret !== undefined ? await hashClientSecret(client.clientSecret) : undefined);
  const methods =
    clientType === 'confidential'
      ? selectRegisteredClientAuthMethods(client).filter(
        (method): method is ClientAuthRecord['client_auth_type'] => method !== 'none',
      )
      : [];
  // [^db.kv.clients.1]
  const clientAuths = methods.flatMap((method): ClientAuthRecord[] =>
    method === 'client_secret_basic' || method === 'client_secret_post'
      ? secretHash === undefined
        ? []
        : [{ client_auth_type: method, secret: secretHash }]
      : [{ client_auth_type: method }],
  );
  const record: ClientRecord = {
    name: client.clientName ?? null,
    client_type: clientType,
    is_deleted: false,
    client_auths: clientAuths,
    redirect_uris: [...client.redirectUris],
    grant_types: [...(client.grantTypes ?? [])],
    scopes: [...(client.scope ?? [])],
    response_types: [...(client.responseTypes ?? [])],
    jwks_uri: client.jwksUri ?? null,
    request_object_signing_alg: client.requestObjectSigningAlg ?? null,
    token_endpoint_auth_signing_alg: client.tokenEndpointAuthSigningAlg ?? null,
    request_uris: [...(client.requestUris ?? [])],
    logo_uri: client.logoUri ?? null,
    policy_uri: client.policyUri ?? null,
    tos_uri: client.tosUri ?? null,
    client_uri: client.clientUri ?? null,
  };
  const payload = otherMetadataOf(client);
  if (payload !== undefined) record.payload = payload;
  await writeRecord(db, keys.client(client.clientId), record);

  for (const [purpose, keySet] of Object.entries(client.keys ?? {})) {
    const listedKeys = (keySet?.keys ?? []) as unknown as Array<Record<string, unknown>>;
    if (listedKeys.length === 0) continue;
    const recordKey = keys.clientJwks(client.clientId, purpose);
    const stored = (await readRecord<ClientJwksRecord>(db, recordKey))?.keys ?? [];
    const storedJson = new Set(stored.map((jwk) => JSON.stringify(jwk)));
    const added = listedKeys.filter((jwk) => !storedJson.has(JSON.stringify(jwk)));
    if (added.length > 0) {
      const jwksRecord: ClientJwksRecord = { keys: [...stored, ...added] };
      await writeRecord(db, recordKey, jwksRecord);
    }
  }
}

function otherMetadataOf(client: ClientRegistration): Record<string, unknown> | undefined {
  const {
    clientId,
    clientName,
    clientType,
    clientSecret,
    clientSecretHash,
    tokenEndpointAuthMethods,
    redirectUris,
    grantTypes,
    scope,
    responseTypes,
    requestUris,
    jwksUri,
    requestObjectSigningAlg,
    tokenEndpointAuthSigningAlg,
    logoUri,
    policyUri,
    tosUri,
    clientUri,
    keys: _keys,
    ...metadata
  } = client;
  const entries = Object.entries(metadata).filter(([, value]) => value !== undefined);
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}
