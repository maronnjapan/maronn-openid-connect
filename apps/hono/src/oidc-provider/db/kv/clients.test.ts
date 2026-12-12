import { hashClientSecret, type Jwk, type TokenClientResolver } from '@maronn-openid-connect/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMapKvDatabase, type MapKvDatabase } from '../../../test-support/databases.js';
import { certificateJwk, RFC9440_CERTIFICATE } from '../../../test-support/mtls.js';
import { createClientKeyResolver, createClientResolver, registerClient } from './clients.js';
import { readRecord, writeRecord } from './database.js';
import { keys, type ClientJwksRecord, type ClientRecord } from './keys.js';

const requestObjectKey: Jwk = { kty: 'RSA', use: 'sig', alg: 'RS256', kid: 'ro-1', n: 'AQAB-n', e: 'AQAB' };
const privateKeyJwtKey: Jwk = { kty: 'EC', use: 'sig', alg: 'ES256', kid: 'pkj-1', crv: 'P-256', x: 'x-1', y: 'y-1' };
const rotatedKey: Jwk = { kty: 'RSA', use: 'sig', alg: 'RS256', kid: 'ro-2', n: 'AQAB-n2', e: 'AQAB' };
// RFC 8705 §2.2.2: the key of a certificate, with the certificate (DER in base64) in x5c (RFC 7517 §4.7).
const certificateKey: Jwk = certificateJwk(RFC9440_CERTIFICATE);

// Metadata without a field of the client record: default_max_age and the ID Token and UserInfo signing algs
// (OIDC Dynamic Client Registration 1.0 §2), the backchannelTokenDeliveryMode ciba adds to RegisteredClient,
// and a member a feature of the project's own adds.
const metadataWithoutField = {
  defaultMaxAge: 300,
  idTokenSignedResponseAlg: 'ES256',
  userinfoSignedResponseAlg: 'RS256',
  backchannelTokenDeliveryMode: 'poll',
  exampleFeatureSetting: { enabled: true, levels: [1, 2] },
} as const;

let db: MapKvDatabase;

beforeEach(() => {
  db = createMapKvDatabase();
});

function clientRecord(clientId: string): Promise<ClientRecord | undefined> {
  return readRecord<ClientRecord>(db, keys.client(clientId));
}

async function markDeleted(clientId: string): Promise<void> {
  const record = await clientRecord(clientId);
  await writeRecord(db, keys.client(clientId), { ...record, is_deleted: true });
}

describe('registerClient', () => {
  describe('Client Authentication', () => {
    it('should save the hash of the client secret, never the secret itself', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        clientName: 'RP One',
        clientSecret: 's3cret',
        redirectUris: ['https://rp.example.com/callback'],
        tokenEndpointAuthMethods: ['client_secret_basic'],
      });

      expect(db.entries().map(([key]) => key)).toEqual(['oidc:client:rp-1']);
      expect(await clientRecord('rp-1')).toEqual({
        name: 'RP One',
        client_type: 'confidential',
        is_deleted: false,
        client_auths: [{ client_auth_type: 'client_secret_basic', secret: await hashClientSecret('s3cret') }],
        redirect_uris: ['https://rp.example.com/callback'],
        grant_types: [],
        scopes: [],
        response_types: [],
        jwks_uri: null,
        request_object_signing_alg: null,
        token_endpoint_auth_signing_alg: null,
        request_uris: [],
        logo_uri: null,
        policy_uri: null,
        tos_uri: null,
        client_uri: null,
      });
    });

    // RFC 7591 §2: a client has one client_secret, whichever method presents it.
    it('should give each token endpoint auth method an entry of its own with the same secret', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        clientSecret: 's3cret',
        redirectUris: ['https://rp.example.com/callback'],
        tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
      });

      const secret = await hashClientSecret('s3cret');
      expect((await clientRecord('rp-1'))?.client_auths).toEqual([
        { client_auth_type: 'client_secret_basic', secret },
        { client_auth_type: 'client_secret_post', secret },
      ]);
    });

    // RFC 7591 §2: token_endpoint_auth_method defaults to client_secret_basic.
    it('should save client_secret_basic for a client registered without tokenEndpointAuthMethods', async () => {
      await registerClient(db, { clientId: 'rp-1', clientSecret: 's3cret', redirectUris: ['https://rp.example.com/callback'] });

      expect((await clientRecord('rp-1'))?.client_auths).toEqual([
        { client_auth_type: 'client_secret_basic', secret: await hashClientSecret('s3cret') },
      ]);
    });

    it('should save a clientSecretHash as it is given', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        clientSecretHash: 'precomputed-hash',
        redirectUris: ['https://rp.example.com/callback'],
      });

      expect((await clientRecord('rp-1'))?.client_auths).toEqual([
        { client_auth_type: 'client_secret_basic', secret: 'precomputed-hash' },
      ]);
    });

    // OAuth 2.1 §2.4: a public client does not authenticate at the token endpoint.
    it('should register a client whose method is none as public, without client authentication', async () => {
      await registerClient(db, { clientId: 'spa', redirectUris: ['https://spa.example.com/cb'], tokenEndpointAuthMethods: ['none'] });

      expect(await clientRecord('spa')).toEqual({
        name: null,
        client_type: 'public',
        is_deleted: false,
        client_auths: [],
        redirect_uris: ['https://spa.example.com/cb'],
        grant_types: [],
        scopes: [],
        response_types: [],
        jwks_uri: null,
        request_object_signing_alg: null,
        token_endpoint_auth_signing_alg: null,
        request_uris: [],
        logo_uri: null,
        policy_uri: null,
        tos_uri: null,
        client_uri: null,
      });
    });

    it('should save no client authentication for a confidential client without a secret', async () => {
      await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] });

      expect(await clientRecord('rp-1')).toEqual({
        name: null,
        client_type: 'confidential',
        is_deleted: false,
        client_auths: [],
        redirect_uris: ['https://rp.example.com/callback'],
        grant_types: [],
        scopes: [],
        response_types: [],
        jwks_uri: null,
        request_object_signing_alg: null,
        token_endpoint_auth_signing_alg: null,
        request_uris: [],
        logo_uri: null,
        policy_uri: null,
        tos_uri: null,
        client_uri: null,
      });
    });

    it('should reject tokenEndpointAuthMethods that list none with another method and save nothing', async () => {
      await expect(
        registerClient(db, {
          clientId: 'rp-1',
          redirectUris: ['https://rp.example.com/callback'],
          tokenEndpointAuthMethods: ['none', 'client_secret_basic'],
        }),
      ).rejects.toThrow('tokenEndpointAuthMethods must not list none together with another method');
      expect(db.entries()).toEqual([]);
    });

    // RFC 8705 §2: a client of mutual TLS authenticates with its client certificate, not a secret.
    it.each(['tls_client_auth', 'self_signed_tls_client_auth'] as const)(
      'should save %s as a client_auths entry without a secret',
      async (method) => {
        await registerClient(db, {
          clientId: 'rp-mtls',
          redirectUris: ['https://rp.example.com/callback'],
          tokenEndpointAuthMethods: [method],
        });

        expect((await clientRecord('rp-mtls'))?.client_auths).toEqual([{ client_auth_type: method }]);
        expect(await createClientResolver(db).findClient('rp-mtls')).toEqual({
          clientId: 'rp-mtls',
          clientType: 'confidential',
          redirectUris: ['https://rp.example.com/callback'],
          tokenEndpointAuthMethods: [method],
        });
      },
    );

    // RFC 8705 §2.2.2 / RFC 7517 §4.7: the certificate of a self_signed_tls_client_auth client is the x5c of its key.
    it('should keep the x5c of a key of the self_signed_tls_client_auth purpose', async () => {
      await registerClient(db, {
        clientId: 'rp-mtls',
        redirectUris: ['https://rp.example.com/callback'],
        tokenEndpointAuthMethods: ['self_signed_tls_client_auth'],
        keys: { self_signed_tls_client_auth: { keys: [certificateKey] } },
      });

      expect(await createClientKeyResolver(db).findClientKeys('rp-mtls', 'self_signed_tls_client_auth')).toEqual({
        keys: [certificateKey],
      });
    });

    // RFC 7591 §2: the one client_secret belongs to the secret methods; a method of mutual TLS has none.
    it('should save a secret method and a method of mutual TLS with the secret on the secret method only', async () => {
      await registerClient(db, {
        clientId: 'rp-both',
        clientSecret: 's3cret',
        redirectUris: ['https://rp.example.com/callback'],
        tokenEndpointAuthMethods: ['client_secret_basic', 'self_signed_tls_client_auth'],
      });

      expect((await clientRecord('rp-both'))?.client_auths).toEqual([
        { client_auth_type: 'client_secret_basic', secret: await hashClientSecret('s3cret') },
        { client_auth_type: 'self_signed_tls_client_auth' },
      ]);
      const resolver: TokenClientResolver = createClientResolver(db);
      expect((await resolver.findClient('rp-both'))?.clientSecretHash).toBe(await hashClientSecret('s3cret'));
    });
  });

  describe('Client Metadata', () => {
    it('should save the redirect URIs, grant types and scopes in the order they are given', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        redirectUris: ['https://rp.example.com/callback', 'https://rp.example.com/other'],
        grantTypes: ['authorization_code', 'refresh_token'],
        scope: ['openid', 'profile'],
      });

      expect(await clientRecord('rp-1')).toMatchObject({
        redirect_uris: ['https://rp.example.com/callback', 'https://rp.example.com/other'],
        grant_types: ['authorization_code', 'refresh_token'],
        scopes: ['openid', 'profile'],
      });
    });

    // OIDC Core 1.0 §3.2.2.1: a client of the Implicit Flow registers its response types.
    it('should save the response types in the order they are given', async () => {
      await registerClient(db, {
        clientId: 'spa',
        redirectUris: ['https://spa.example.com/cb'],
        grantTypes: ['implicit'],
        responseTypes: ['id_token token', 'id_token'],
        tokenEndpointAuthMethods: ['none'],
      });

      expect(await clientRecord('spa')).toMatchObject({
        grant_types: ['implicit'],
        response_types: ['id_token token', 'id_token'],
      });
    });

    it('should save the metadata without a field in the payload of the record, without the secret and the keys', async () => {
      await registerClient(db, {
        clientId: 'rp-meta',
        clientSecret: 's3cret',
        redirectUris: ['https://rp.example.com/callback'],
        tokenEndpointAuthMethods: ['client_secret_basic'],
        keys: { request_object: { keys: [requestObjectKey] } },
        ...metadataWithoutField,
      });

      expect((await clientRecord('rp-meta'))?.payload).toStrictEqual({
        defaultMaxAge: 300,
        idTokenSignedResponseAlg: 'ES256',
        userinfoSignedResponseAlg: 'RS256',
        backchannelTokenDeliveryMode: 'poll',
        exampleFeatureSetting: { enabled: true, levels: [1, 2] },
      });
    });

    it('should write no payload for a client whose metadata all has fields', async () => {
      await registerClient(db, {
        clientId: 'rp-fields',
        clientName: 'Fields RP',
        clientType: 'confidential',
        clientSecret: 's3cret',
        redirectUris: ['https://rp.example.com/callback'],
        grantTypes: ['authorization_code'],
        scope: ['openid'],
        responseTypes: ['code'],
        requestUris: ['https://rp.example.com/request.jwt'],
        tokenEndpointAuthMethods: ['client_secret_basic', 'private_key_jwt'],
        tokenEndpointAuthSigningAlg: 'ES256',
        requestObjectSigningAlg: 'ES256',
        logoUri: 'https://rp.example.com/logo.png',
        policyUri: 'https://rp.example.com/privacy',
        tosUri: 'https://rp.example.com/terms',
        clientUri: 'https://rp.example.com/',
        keys: { private_key_jwt: { keys: [privateKeyJwtKey] } },
        defaultMaxAge: undefined,
      });

      expect(await clientRecord('rp-fields')).not.toHaveProperty('payload');
    });

    it('should write no payload for a client registered with a clientSecretHash and a jwksUri', async () => {
      await registerClient(db, {
        clientId: 'rp-hash',
        clientSecretHash: 'precomputed-hash',
        redirectUris: ['https://rp.example.com/callback'],
        tokenEndpointAuthMethods: ['client_secret_basic'],
        jwksUri: 'https://rp.example.com/jwks.json',
      });

      expect(await clientRecord('rp-hash')).not.toHaveProperty('payload');
    });
  });

  describe('Client Key Source and Request Object Alg', () => {
    // RFC 7591 §2 jwks_uri / OIDC Dynamic Client Registration 1.0 §2 request_object_signing_alg.
    it('should save the jwksUri and the requestObjectSigningAlg in the client record', async () => {
      await registerClient(db, {
        clientId: 'rp-uri',
        redirectUris: ['https://rp.example.com/callback'],
        jwksUri: 'https://rp.example.com/jwks.json',
        requestObjectSigningAlg: 'ES256',
      });

      expect(await clientRecord('rp-uri')).toMatchObject({
        jwks_uri: 'https://rp.example.com/jwks.json',
        request_object_signing_alg: 'ES256',
      });
    });

    it('should write null for a jwksUri and a requestObjectSigningAlg the client did not register', async () => {
      await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] });

      expect(await clientRecord('rp-1')).toMatchObject({ jwks_uri: null, request_object_signing_alg: null });
    });

    // UC-20 / D-17: one source of keys per client, as RFC 7591 §2 asks of jwks and jwks_uri.
    it('should reject a client that registers both a jwksUri and keys, and save nothing', async () => {
      await expect(
        registerClient(db, {
          clientId: 'rp-1',
          redirectUris: ['https://rp.example.com/callback'],
          jwksUri: 'https://rp.example.com/jwks.json',
          keys: { request_object: { keys: [requestObjectKey] } },
        }),
      ).rejects.toThrow('Client rp-1 registers both jwksUri and keys: register one of them (RFC 7591 §2)');
      expect(db.entries()).toEqual([]);
    });

    it('should reject a jwksUri with a fragment and save nothing', async () => {
      await expect(
        registerClient(db, {
          clientId: 'rp-1',
          redirectUris: ['https://rp.example.com/callback'],
          jwksUri: 'https://rp.example.com/jwks.json#key',
        }),
      ).rejects.toThrow('Client rp-1 has an invalid jwksUri: jwks_uri must not contain a fragment');
      expect(db.entries()).toEqual([]);
    });
  });

  describe('Registering Again', () => {
    it('should replace an earlier registration with the same client_id', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        clientSecret: 'old',
        redirectUris: ['https://old.example.com/cb'],
        grantTypes: ['refresh_token'],
        scope: ['openid'],
      });
      await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://new.example.com/cb'] });

      expect(await clientRecord('rp-1')).toEqual({
        name: null,
        client_type: 'confidential',
        is_deleted: false,
        client_auths: [],
        redirect_uris: ['https://new.example.com/cb'],
        grant_types: [],
        scopes: [],
        response_types: [],
        jwks_uri: null,
        request_object_signing_alg: null,
        token_endpoint_auth_signing_alg: null,
        request_uris: [],
        logo_uri: null,
        policy_uri: null,
        tos_uri: null,
        client_uri: null,
      });
    });

    it('should replace the payload, and drop it when the metadata without a field is left out', async () => {
      await registerClient(db, { clientId: 'rp-meta', redirectUris: ['https://rp.example.com/callback'], ...metadataWithoutField });
      await registerClient(db, { clientId: 'rp-meta', redirectUris: ['https://rp.example.com/callback'], defaultMaxAge: 60 });

      expect((await clientRecord('rp-meta'))?.payload).toStrictEqual({ defaultMaxAge: 60 });

      await registerClient(db, { clientId: 'rp-meta', redirectUris: ['https://rp.example.com/callback'] });

      expect(await clientRecord('rp-meta')).not.toHaveProperty('payload');
    });

    it('should make a deleted client known again when it is registered again', async () => {
      await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] });
      await markDeleted('rp-1');

      await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] });

      expect((await clientRecord('rp-1'))?.is_deleted).toBe(false);
    });
  });

  describe('Client Keys', () => {
    it('should save the keys of each purpose under the key of that purpose', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        redirectUris: ['https://rp.example.com/callback'],
        keys: { request_object: { keys: [requestObjectKey] }, private_key_jwt: { keys: [privateKeyJwtKey] } },
      });

      expect(await readRecord<ClientJwksRecord>(db, keys.clientJwks('rp-1', 'request_object'))).toEqual({
        keys: [requestObjectKey],
      });
      expect(await readRecord<ClientJwksRecord>(db, keys.clientJwks('rp-1', 'private_key_jwt'))).toEqual({
        keys: [privateKeyJwtKey],
      });
    });

    it('should write no key record for a purpose listed without keys', async () => {
      await registerClient(db, {
        clientId: 'rp-1',
        redirectUris: ['https://rp.example.com/callback'],
        keys: { request_object: { keys: [] } },
      });

      expect(db.entries().map(([key]) => key)).toEqual(['oidc:client:rp-1']);
    });

    it('should append a new key to the stored keys of its purpose and add a listed key only once', async () => {
      const client = { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] };
      await registerClient(db, { ...client, keys: { request_object: { keys: [requestObjectKey] } } });
      await registerClient(db, client);
      await registerClient(db, { ...client, keys: { request_object: { keys: [rotatedKey, requestObjectKey] } } });

      expect(await readRecord<ClientJwksRecord>(db, keys.clientJwks('rp-1', 'request_object'))).toEqual({
        keys: [requestObjectKey, rotatedKey],
      });
    });
  });
});

describe('createClientResolver', () => {
  it('should turn the record of a confidential client into a RegisteredClient with the hash of its secret', async () => {
    await registerClient(db, {
      clientId: 'rp-1',
      clientSecret: 's3cret',
      redirectUris: ['https://rp.example.com/callback'],
      grantTypes: ['authorization_code', 'refresh_token'],
      scope: ['openid', 'profile'],
      tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
    });

    expect(await createClientResolver(db).findClient('rp-1')).toEqual({
      clientId: 'rp-1',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
      grantTypes: ['authorization_code', 'refresh_token'],
      scope: ['openid', 'profile'],
      tokenEndpointAuthMethods: ['client_secret_basic', 'client_secret_post'],
      clientSecretHash: await hashClientSecret('s3cret'),
    });
  });

  // OAuth 2.1 §2.4: a public client presents only its client_id.
  it('should find a public client with the method none and no secret', async () => {
    await registerClient(db, { clientId: 'spa', redirectUris: ['https://spa.example.com/cb'], tokenEndpointAuthMethods: ['none'] });

    expect(await createClientResolver(db).findClient('spa')).toEqual({
      clientId: 'spa',
      clientType: 'public',
      redirectUris: ['https://spa.example.com/cb'],
      tokenEndpointAuthMethods: ['none'],
    });
  });

  it('should find a confidential client without a secret with no method and no secret', async () => {
    await registerClient(db, {
      clientId: 'rp-1',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['client_secret_post'],
    });

    expect(await createClientResolver(db).findClient('rp-1')).toEqual({
      clientId: 'rp-1',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
    });
  });

  // OIDC Dynamic Client Registration 1.0 §2: response_types decides which
  // response types the authorization endpoint accepts from the client.
  it('should find the response types a client registered', async () => {
    await registerClient(db, {
      clientId: 'spa',
      redirectUris: ['https://spa.example.com/cb'],
      grantTypes: ['implicit'],
      responseTypes: ['id_token token', 'id_token'],
      tokenEndpointAuthMethods: ['none'],
    });

    expect(await createClientResolver(db).findClient('spa')).toEqual({
      clientId: 'spa',
      clientType: 'public',
      redirectUris: ['https://spa.example.com/cb'],
      grantTypes: ['implicit'],
      responseTypes: ['id_token token', 'id_token'],
      tokenEndpointAuthMethods: ['none'],
    });
  });

  it('should find the jwksUri and the requestObjectSigningAlg of a client', async () => {
    await registerClient(db, {
      clientId: 'rp-uri',
      redirectUris: ['https://rp.example.com/callback'],
      jwksUri: 'https://rp.example.com/jwks.json',
      requestObjectSigningAlg: 'ES256',
    });

    expect(await createClientResolver(db).findClient('rp-uri')).toEqual({
      clientId: 'rp-uri',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
      jwksUri: 'https://rp.example.com/jwks.json',
      requestObjectSigningAlg: 'ES256',
    });
  });

  it('should find the metadata without a field that a client registered', async () => {
    await registerClient(db, {
      clientId: 'rp-meta',
      clientSecret: 's3cret',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['client_secret_basic'],
      ...metadataWithoutField,
    });

    expect(await createClientResolver(db).findClient('rp-meta')).toEqual({
      clientId: 'rp-meta',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['client_secret_basic'],
      clientSecretHash: await hashClientSecret('s3cret'),
      defaultMaxAge: 300,
      idTokenSignedResponseAlg: 'ES256',
      userinfoSignedResponseAlg: 'RS256',
      backchannelTokenDeliveryMode: 'poll',
      exampleFeatureSetting: { enabled: true, levels: [1, 2] },
    });
  });

  it('should take a member from its field over a payload member of the same name', async () => {
    await registerClient(db, { clientId: 'rp-1', clientName: 'Field RP', redirectUris: ['https://rp.example.com/callback'] });
    const record = await clientRecord('rp-1');
    await writeRecord(db, keys.client('rp-1'), {
      ...record,
      payload: { clientName: 'Payload RP', clientType: 'public', defaultMaxAge: 60 },
    });

    expect(await createClientResolver(db).findClient('rp-1')).toEqual({
      clientId: 'rp-1',
      clientName: 'Field RP',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
      defaultMaxAge: 60,
    });
  });

  it('should find a registered client without its public keys', async () => {
    await registerClient(db, {
      clientId: 'rp-1',
      redirectUris: ['https://rp.example.com/callback'],
      keys: { request_object: { keys: [requestObjectKey] } },
    });

    expect(await createClientResolver(db).findClient('rp-1')).toEqual({
      clientId: 'rp-1',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
    });
  });

  it('should find a client registered after the resolver was created, and null for an unknown one', async () => {
    const resolver = createClientResolver(db);

    await registerClient(db, { clientId: 'late', redirectUris: ['https://late.example.com/cb'] });

    expect(await resolver.findClient('late')).toEqual({
      clientId: 'late',
      clientType: 'confidential',
      redirectUris: ['https://late.example.com/cb'],
    });
    expect(await resolver.findClient('unknown')).toBeNull();
  });

  it('should return null for a deleted client', async () => {
    await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] });
    await markDeleted('rp-1');

    expect(await createClientResolver(db).findClient('rp-1')).toBeNull();
  });

  // RFC 7591 §2: a client has one client_secret, so entries with two secrets are a configuration error.
  it('should reject a client whose client_auths entries carry different secrets', async () => {
    const record: ClientRecord = {
      name: null,
      client_type: 'confidential',
      is_deleted: false,
      client_auths: [
        { client_auth_type: 'client_secret_basic', secret: 'hash-1' },
        { client_auth_type: 'client_secret_post', secret: 'hash-2' },
      ],
      redirect_uris: ['https://rp.example.com/callback'],
      grant_types: [],
      scopes: [],
      response_types: [],
      jwks_uri: null,
      request_object_signing_alg: null,
      token_endpoint_auth_signing_alg: null,
      request_uris: [],
      logo_uri: null,
      policy_uri: null,
      tos_uri: null,
      client_uri: null,
    };
    await writeRecord(db, keys.client('rp-1'), record);

    await expect(createClientResolver(db).findClient('rp-1')).rejects.toThrow(
      'Client rp-1 has client_auths entries with different secrets',
    );
  });

  // RFC 7591 §2 / OIDC Core 1.0 §9: the one client_secret is that of the secret methods; private_key_jwt has none.
  it('should check the one secret over the secret entries only', async () => {
    const record: ClientRecord = {
      name: null,
      client_type: 'confidential',
      is_deleted: false,
      client_auths: [
        { client_auth_type: 'client_secret_basic', secret: 'hash-1' },
        { client_auth_type: 'private_key_jwt' },
        { client_auth_type: 'client_secret_post', secret: 'hash-1' },
      ],
      redirect_uris: ['https://rp.example.com/callback'],
      grant_types: [],
      scopes: [],
      response_types: [],
      jwks_uri: null,
      request_object_signing_alg: null,
      token_endpoint_auth_signing_alg: null,
      request_uris: [],
      logo_uri: null,
      policy_uri: null,
      tos_uri: null,
      client_uri: null,
    };
    await writeRecord(db, keys.client('rp-1'), record);

    expect(await createClientResolver(db).findClient('rp-1')).toEqual({
      clientId: 'rp-1',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['client_secret_basic', 'private_key_jwt', 'client_secret_post'],
      clientSecretHash: 'hash-1',
    });
  });
});

describe('createClientKeyResolver', () => {
  it('should return the keys a client registered for the purpose, and none for another purpose or client', async () => {
    await registerClient(db, {
      clientId: 'rp-1',
      redirectUris: ['https://rp.example.com/callback'],
      keys: { request_object: { keys: [requestObjectKey] } },
    });
    const resolver = createClientKeyResolver(db);

    expect(await resolver.findClientKeys('rp-1', 'request_object')).toEqual({ keys: [requestObjectKey] });
    expect(await resolver.findClientKeys('rp-1', 'private_key_jwt')).toEqual({ keys: [] });
    expect(await resolver.findClientKeys('unknown', 'request_object')).toEqual({ keys: [] });
  });

  it('should return no keys for a deleted client', async () => {
    await registerClient(db, {
      clientId: 'rp-1',
      redirectUris: ['https://rp.example.com/callback'],
      keys: { request_object: { keys: [requestObjectKey] } },
    });
    await markDeleted('rp-1');

    expect(await createClientKeyResolver(db).findClientKeys('rp-1', 'request_object')).toEqual({ keys: [] });
  });

  it('should return the keys written into the store while the OP runs from the next call', async () => {
    await registerClient(db, { clientId: 'rp-1', redirectUris: ['https://rp.example.com/callback'] });
    const resolver = createClientKeyResolver(db);
    const before = await resolver.findClientKeys('rp-1', 'dpop');

    await writeRecord(db, keys.clientJwks('rp-1', 'dpop'), { keys: [privateKeyJwtKey] });

    expect(before).toEqual({ keys: [] });
    expect(await resolver.findClientKeys('rp-1', 'dpop')).toEqual({ keys: [privateKeyJwtKey] });
  });
});

// OIDC Core 1.0 §9 / OIDC Dynamic Client Registration 1.0 §2: private_key_jwt, request_uris
// and what the login and consent screens show about a statically registered client.
describe('registerClient with private_key_jwt and display metadata', () => {
  it('should find a private_key_jwt client with its signing alg, request_uris and display metadata', async () => {
    await registerClient(db, {
      clientId: 'rp-jwt',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['private_key_jwt'],
      tokenEndpointAuthSigningAlg: 'ES256',
      jwksUri: 'https://rp.example.com/jwks.json',
      requestUris: ['https://rp.example.com/ro/1#abc'],
      clientName: 'Example RP',
      logoUri: 'https://rp.example.com/logo.png',
      policyUri: 'https://rp.example.com/privacy',
      tosUri: 'https://rp.example.com/terms',
      clientUri: 'https://rp.example.com/',
    });

    expect(await clientRecord('rp-jwt')).toMatchObject({
      name: 'Example RP',
      client_auths: [{ client_auth_type: 'private_key_jwt' }],
      token_endpoint_auth_signing_alg: 'ES256',
      request_uris: ['https://rp.example.com/ro/1#abc'],
      logo_uri: 'https://rp.example.com/logo.png',
      policy_uri: 'https://rp.example.com/privacy',
      tos_uri: 'https://rp.example.com/terms',
      client_uri: 'https://rp.example.com/',
    });
    expect(await createClientResolver(db).findClient('rp-jwt')).toEqual({
      clientId: 'rp-jwt',
      clientType: 'confidential',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['private_key_jwt'],
      tokenEndpointAuthSigningAlg: 'ES256',
      jwksUri: 'https://rp.example.com/jwks.json',
      requestUris: ['https://rp.example.com/ro/1#abc'],
      clientName: 'Example RP',
      logoUri: 'https://rp.example.com/logo.png',
      policyUri: 'https://rp.example.com/privacy',
      tosUri: 'https://rp.example.com/terms',
      clientUri: 'https://rp.example.com/',
    });
  });

  it('should find every method of a client that registers a secret method and private_key_jwt', async () => {
    await registerClient(db, {
      clientId: 'rp-both',
      clientSecret: 's3cret',
      redirectUris: ['https://rp.example.com/callback'],
      tokenEndpointAuthMethods: ['private_key_jwt', 'client_secret_basic'],
    });

    expect((await clientRecord('rp-both'))?.client_auths).toEqual([
      { client_auth_type: 'private_key_jwt' },
      { client_auth_type: 'client_secret_basic', secret: await hashClientSecret('s3cret') },
    ]);
    // The entries keep the order the methods were registered in.
    expect(await createClientResolver(db).findClient('rp-both')).toMatchObject({
      tokenEndpointAuthMethods: ['private_key_jwt', 'client_secret_basic'],
      clientSecretHash: await hashClientSecret('s3cret'),
    });
  });
});
