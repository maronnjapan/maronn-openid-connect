import {
  hashClientSecret,
  isPublicTokenClient,
  selectRegisteredClientAuthMethods,
  type ClientAuthMethod,
  type ClientKeyPurpose,
  type ClientKeyResolver,
  type ClientResolver,
  type Jwk,
  type JwkSet,
  type TokenClientResolver,
} from '../../core/index.js';
import { assertClientJwksUriRegistration } from '../../client-jwks-uri.js';
import type { ClientRegistration, RegisteredClient } from '../../config.js';
import type { SqlDatabase } from './database.js';

export function createClientResolver(db: SqlDatabase): ClientResolver & TokenClientResolver {
  return {
    async findClient(clientId: string): Promise<RegisteredClient | null> {
      const [client] = await db.all<{
        id: string;
        name: string | null;
        client_type: string;
        jwks_uri: string | null;
        request_object_signing_alg: string | null;
        token_endpoint_auth_signing_alg: string | null;
        logo_uri: string | null;
        policy_uri: string | null;
        tos_uri: string | null;
        client_uri: string | null;
        payload: string | null;
      }>({
        sql:
          'SELECT id, name, client_type, jwks_uri, request_object_signing_alg, token_endpoint_auth_signing_alg, ' +
          'logo_uri, policy_uri, tos_uri, client_uri, payload FROM clients WHERE id = ? AND is_deleted = FALSE',
        params: [clientId],
      });
      if (!client) return null;
      const auths = await db.all<{ client_auth_type: string; secret: string | null }>({
        sql:
          'SELECT a.client_auth_type, s.secret FROM client_auths a ' +
          'LEFT JOIN client_secrets s ON s.id = a.id WHERE a.client_id = ? ORDER BY a.id',
        params: [clientId],
      });
      const redirectUris = await db.all<{ value: string }>({
        sql: 'SELECT value FROM client_redirect_uris WHERE client_id = ? ORDER BY id',
        params: [clientId],
      });
      const grantTypes = await db.all<{ grant_type: string }>({
        sql: 'SELECT grant_type FROM client_grant_types WHERE client_id = ? ORDER BY id',
        params: [clientId],
      });
      const scopes = await db.all<{ value: string }>({
        sql: 'SELECT value FROM client_scopes WHERE client_id = ? ORDER BY id',
        params: [clientId],
      });
      const responseTypes = await db.all<{ response_type: string }>({
        sql: 'SELECT response_type FROM client_response_types WHERE client_id = ? ORDER BY id',
        params: [clientId],
      });
      const requestUris = await db.all<{ value: string }>({
        sql: 'SELECT value FROM client_request_uris WHERE client_id = ? ORDER BY id',
        params: [clientId],
      });

      const registered: RegisteredClient = {
        ...(client.payload === null ? {} : parsePayload(clientId, client.payload)),
        clientId: client.id,
        clientType: client.client_type === 'public' ? 'public' : 'confidential',
        redirectUris: redirectUris.map((row) => row.value),
      };
      if (grantTypes.length > 0) registered.grantTypes = grantTypes.map((row) => row.grant_type);
      if (scopes.length > 0) registered.scope = scopes.map((row) => row.value);
      if (responseTypes.length > 0) registered.responseTypes = responseTypes.map((row) => row.response_type);
      if (client.jwks_uri !== null) registered.jwksUri = client.jwks_uri;
      if (client.request_object_signing_alg !== null) {
        registered.requestObjectSigningAlg = client.request_object_signing_alg;
      }
      if (client.token_endpoint_auth_signing_alg !== null) {
        registered.tokenEndpointAuthSigningAlg = client.token_endpoint_auth_signing_alg;
      }
      if (requestUris.length > 0) registered.requestUris = requestUris.map((row) => row.value);
      if (client.name !== null) registered.clientName = client.name;
      if (client.logo_uri !== null) registered.logoUri = client.logo_uri;
      if (client.policy_uri !== null) registered.policyUri = client.policy_uri;
      if (client.tos_uri !== null) registered.tosUri = client.tos_uri;
      if (client.client_uri !== null) registered.clientUri = client.client_uri;

      if (registered.clientType === 'public') {
        registered.tokenEndpointAuthMethods = ['none'];
      } else if (auths.length > 0) {
        registered.tokenEndpointAuthMethods = auths.map((auth) => auth.client_auth_type as ClientAuthType);
        const secretAuths = auths.filter((auth) => isSecretClientAuthType(auth.client_auth_type));
        if (secretAuths[0]) {
          const secret = secretAuths[0].secret;
          if (secretAuths.some((auth) => auth.secret !== secret)) {
            throw new Error('Client ' + clientId + ' has client_auths rows with different secrets');
          }
          if (secret !== null) registered.clientSecretHash = secret;
        }
      }
      return registered;
    },
  };
}

type ClientAuthType = Exclude<ClientAuthMethod, 'none'>;

const SECRET_CLIENT_AUTH_TYPES: readonly string[] = ['client_secret_basic', 'client_secret_post'];

function isSecretClientAuthType(clientAuthType: string): boolean {
  return SECRET_CLIENT_AUTH_TYPES.includes(clientAuthType);
}

export function createClientKeyResolver(db: SqlDatabase): ClientKeyResolver {
  return {
    async findClientKeys(clientId: string, purpose: ClientKeyPurpose): Promise<JwkSet> {
      const rows = await db.all<{ jwk: string }>({
        sql:
          'SELECT k.jwk FROM client_jwks k JOIN clients c ON c.id = k.client_id ' +
          'WHERE k.client_id = ? AND k.purpose = ? AND c.is_deleted = FALSE ORDER BY k.id',
        params: [clientId, purpose],
      });
      return { keys: rows.map((row) => parseJwk(clientId, row.jwk)) };
    },
  };
}

function parseJwk(clientId: string, json: string): Jwk {
  let jwk: unknown;
  try {
    jwk = JSON.parse(json);
  } catch {
    jwk = undefined;
  }
  if (typeof jwk !== 'object' || jwk === null || Array.isArray(jwk)) {
    throw new Error('Client ' + clientId + ' has a client_jwks row that is not a JSON JWK');
  }
  return jwk as Jwk;
}

function parsePayload(clientId: string, json: string): Record<string, unknown> {
  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch {
    payload = undefined;
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error('Client ' + clientId + ' has a payload that is not a JSON object');
  }
  return payload as Record<string, unknown>;
}

export async function registerClient(db: SqlDatabase, client: ClientRegistration): Promise<void> {
  assertClientJwksUriRegistration(client);
  const clientType = client.clientType ?? (isPublicTokenClient(client) ? 'public' : 'confidential');
  const payload = otherMetadataOf(client);
  await db.run({
    sql:
      'INSERT INTO clients (id, name, client_type, is_deleted, jwks_uri, request_object_signing_alg, ' +
      'token_endpoint_auth_signing_alg, logo_uri, policy_uri, tos_uri, client_uri, payload) ' +
      'VALUES (?, ?, ?, FALSE, ?, ?, ?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT (id) DO UPDATE SET name = excluded.name, client_type = excluded.client_type, ' +
      'is_deleted = FALSE, jwks_uri = excluded.jwks_uri, ' +
      'request_object_signing_alg = excluded.request_object_signing_alg, ' +
      'token_endpoint_auth_signing_alg = excluded.token_endpoint_auth_signing_alg, ' +
      'logo_uri = excluded.logo_uri, policy_uri = excluded.policy_uri, tos_uri = excluded.tos_uri, ' +
      'client_uri = excluded.client_uri, payload = excluded.payload',
    params: [
      client.clientId,
      client.clientName ?? null,
      clientType,
      client.jwksUri ?? null,
      client.requestObjectSigningAlg ?? null,
      client.tokenEndpointAuthSigningAlg ?? null,
      client.logoUri ?? null,
      client.policyUri ?? null,
      client.tosUri ?? null,
      client.clientUri ?? null,
      payload === undefined ? null : JSON.stringify(payload),
    ],
  });

  const secretHash =
    client.clientSecretHash ??
    (client.clientSecret !== undefined ? await hashClientSecret(client.clientSecret) : undefined);
  const methods =
    clientType === 'confidential'
      ? selectRegisteredClientAuthMethods(client).filter((method): method is ClientAuthType => method !== 'none')
      : [];
  // [^db.sql.clients.1]
  const auths: Array<{ id: string; method: ClientAuthType; secretHash?: string }> = [];
  for (const method of methods) {
    if (!isSecretClientAuthType(method)) {
      auths.push({ id: await childRowId(client.clientId, 'client_auths', method), method });
    } else if (secretHash !== undefined) {
      auths.push({ id: await childRowId(client.clientId, 'client_auths', method), method, secretHash });
    }
  }
  const authIds = auths.map((auth) => auth.id);
  // [^db.sql.clients.2]
  await db.run({
    sql: exceptIds('DELETE FROM client_secrets WHERE id IN (SELECT id FROM client_auths WHERE client_id = ?)', authIds),
    params: [client.clientId, ...authIds],
  });
  await db.run({
    sql: exceptIds('DELETE FROM client_auths WHERE client_id = ?', authIds),
    params: [client.clientId, ...authIds],
  });
  for (const auth of auths) {
    await db.run({
      sql: 'INSERT INTO client_auths (id, client_id, client_auth_type) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING',
      params: [auth.id, client.clientId, auth.method],
    });
    if (auth.secretHash !== undefined) {
      await db.run({
        sql:
          'INSERT INTO client_secrets (id, client_auth_type, secret) VALUES (?, ?, ?) ' +
          'ON CONFLICT (id) DO UPDATE SET secret = excluded.secret',
        params: [auth.id, auth.method, auth.secretHash],
      });
    }
  }
  for (const [purpose, keySet] of Object.entries(client.keys ?? {})) {
    for (const key of keySet?.keys ?? []) {
      const jwk = JSON.stringify(key);
      await db.run({
        sql:
          'INSERT INTO client_jwks (id, client_id, purpose, jwk) VALUES (?, ?, ?, ?) ' +
          'ON CONFLICT (id) DO NOTHING',
        params: [
          await childRowId(client.clientId, 'client_jwks', JSON.stringify([purpose, jwk])),
          client.clientId,
          purpose,
          jwk,
        ],
      });
    }
  }

  const childValues: Array<[table: string, column: string, values: readonly string[]]> = [
    ['client_redirect_uris', 'value', client.redirectUris],
    ['client_grant_types', 'grant_type', client.grantTypes ?? []],
    ['client_scopes', 'value', client.scope ?? []],
    ['client_response_types', 'response_type', client.responseTypes ?? []],
    ['client_request_uris', 'value', client.requestUris ?? []],
  ];
  for (const [table, column, values] of childValues) {
    const ids: string[] = [];
    for (const value of values) {
      const id = await childRowId(client.clientId, table, value);
      ids.push(id);
      await db.run({
        sql: 'INSERT INTO ' + table + ' (id, client_id, ' + column + ') VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING',
        params: [id, client.clientId, value],
      });
    }
    await db.run({
      sql: exceptIds('DELETE FROM ' + table + ' WHERE client_id = ?', ids),
      params: [client.clientId, ...ids],
    });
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

async function childRowId(clientId: string, table: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([clientId, table, value])),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function exceptIds(sql: string, keep: readonly string[]): string {
  return keep.length === 0 ? sql : sql + ' AND id NOT IN (' + keep.map(() => '?').join(', ') + ')';
}
