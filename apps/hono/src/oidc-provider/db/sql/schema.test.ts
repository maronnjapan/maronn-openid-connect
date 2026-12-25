import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { SCHEMA_SQL } from './schema.js';

let sqlite: DatabaseSync;

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA_SQL);
});

/** client_auths and client_secrets as a CLI before the methods of mutual TLS (RFC 8705 §2) created them. */
const CLIENT_AUTH_TABLES_BEFORE_MUTUAL_TLS = `
  CREATE TABLE client_auths (
    id               TEXT PRIMARY KEY,
    client_id        TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
    client_auth_type VARCHAR(1000) NOT NULL
      CHECK (client_auth_type IN ('client_secret_basic', 'client_secret_post', 'private_key_jwt')),
    UNIQUE (id, client_auth_type)
  );
  CREATE TABLE client_secrets (
    id               TEXT PRIMARY KEY,
    client_auth_type VARCHAR(1000) NOT NULL
      CHECK (client_auth_type IN ('client_secret_basic', 'client_secret_post')),
    secret           VARCHAR(5000) NOT NULL,
    FOREIGN KEY (id, client_auth_type)
      REFERENCES client_auths (id, client_auth_type) ON DELETE CASCADE
  );
`;

function tableNames(): string[] {
  const rows = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{
    name: string;
  }>;
  return rows.map((row) => row.name);
}

function insertClient(id: string): void {
  sqlite.prepare("INSERT INTO clients (id, client_type) VALUES (?, 'confidential')").run(id);
}

function insertTransaction(id: string): void {
  sqlite
    .prepare("INSERT INTO transactions (transaction_id, status, created_at, expired_at, payload) VALUES (?, 'requested', 0, 60, '{}')")
    .run(id);
}

describe('SCHEMA_SQL', () => {
  describe('Tables', () => {
    it('should create every table the stores, clients and users of db/sql use', () => {
      expect(tableNames()).toEqual([
        'access_tokens',
        'auth_users',
        'authentication_requests',
        'browser_session_clients',
        'browser_sessions',
        'client_assertion_jtis',
        'client_auths',
        'client_grant_types',
        'client_jwks',
        'client_redirect_uris',
        'client_request_uris',
        'client_response_types',
        'client_scopes',
        'client_secrets',
        'clients',
        'codes',
        'consent_grants',
        'consent_scopes',
        'dynamically_registered_clients',
        'federated_identities',
        'pushed_authorization_requests',
        'refresh_tokens',
        'transactions',
        'upstream_auth_requests',
        'users',
      ]);
    });

    it('should run again on a database that has the tables and keep their rows', () => {
      insertClient('rp-1');

      sqlite.exec(SCHEMA_SQL);

      expect(sqlite.prepare('SELECT id FROM clients').all()).toEqual([{ id: 'rp-1' }]);
    });

    it('should default is_deleted of a client to FALSE', () => {
      insertClient('rp-1');

      expect(sqlite.prepare('SELECT is_deleted FROM clients').all()).toEqual([{ is_deleted: 0 }]);
    });

    // RFC 7591 §2 / OIDC Dynamic Client Registration 1.0 §2: NULL is metadata the client did not register.
    it('should default the single-valued metadata of a client to NULL', () => {
      insertClient('rp-1');

      expect(
        sqlite
          .prepare(
            'SELECT name, jwks_uri, request_object_signing_alg, token_endpoint_auth_signing_alg, ' +
              'logo_uri, policy_uri, tos_uri, client_uri FROM clients',
          )
          .all(),
      ).toEqual([
        {
          name: null,
          jwks_uri: null,
          request_object_signing_alg: null,
          token_endpoint_auth_signing_alg: null,
          logo_uri: null,
          policy_uri: null,
          tos_uri: null,
          client_uri: null,
        },
      ]);
    });

    // Not in the ER model: the metadata of a client without a column, which a client without any leaves NULL.
    it('should default the payload of a client to NULL', () => {
      insertClient('rp-1');

      expect(sqlite.prepare('SELECT payload FROM clients').all()).toEqual([{ payload: null }]);
    });

    // packages/cli/README.md: a database created before clients.payload adds it with this statement.
    it('should give a clients table without payload the same columns after ALTER TABLE clients ADD COLUMN payload TEXT', () => {
      const columnsOf = (database: DatabaseSync): unknown[] => database.prepare('PRAGMA table_info(clients)').all();
      const created = columnsOf(sqlite);
      sqlite.exec('ALTER TABLE clients DROP COLUMN payload');

      sqlite.exec('ALTER TABLE clients ADD COLUMN payload TEXT');

      expect(columnsOf(sqlite)).toEqual(created);
    });

    // packages/cli/README.md: a database created before browser_sessions.login_methods adds it with this statement.
    it('should give a browser_sessions table without login_methods the same columns after ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT', () => {
      const columnsOf = (database: DatabaseSync): unknown[] =>
        database.prepare('PRAGMA table_info(browser_sessions)').all();
      const created = columnsOf(sqlite);
      sqlite.exec('ALTER TABLE browser_sessions DROP COLUMN login_methods');

      sqlite.exec('ALTER TABLE browser_sessions ADD COLUMN login_methods TEXT');

      expect(columnsOf(sqlite)).toEqual(created);
    });
  });

  describe('Constraints', () => {
    it('should reject a client_type other than public and confidential', () => {
      expect(() => sqlite.prepare("INSERT INTO clients (id, client_type) VALUES ('rp-1', 'other')").run()).toThrow(
        'CHECK constraint failed',
      );
    });

    it('should reject a transaction status outside the flow of a transaction', () => {
      expect(() =>
        sqlite
          .prepare(
            "INSERT INTO transactions (transaction_id, status, created_at, expired_at, payload) VALUES ('txn-1', 'done', 0, 60, '{}')",
          )
          .run(),
      ).toThrow('CHECK constraint failed');
    });

    it('should reject a client_auths row of a client that does not exist', () => {
      expect(() =>
        sqlite
          .prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'unknown', 'client_secret_basic')")
          .run(),
      ).toThrow('FOREIGN KEY constraint failed');
    });

    it('should reject a client secret whose client_auth_type differs from its client_auths row', () => {
      insertClient('rp-1');
      sqlite
        .prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', 'client_secret_basic')")
        .run();

      expect(() =>
        sqlite
          .prepare("INSERT INTO client_secrets (id, client_auth_type, secret) VALUES ('auth-1', 'client_secret_post', 'hash')")
          .run(),
      ).toThrow('FOREIGN KEY constraint failed');
    });

    // OIDC Core 1.0 §9: private_key_jwt is a method of the client, like the secret methods.
    it('should accept a private_key_jwt client_auths row', () => {
      insertClient('rp-1');
      sqlite.prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', 'private_key_jwt')").run();

      expect(sqlite.prepare('SELECT client_id, client_auth_type FROM client_auths').all()).toEqual([
        { client_id: 'rp-1', client_auth_type: 'private_key_jwt' },
      ]);
    });

    // OIDC Core 1.0 §9: a private_key_jwt client proves itself with a signed assertion, not a secret.
    it('should reject a client secret for a private_key_jwt row', () => {
      insertClient('rp-1');
      sqlite.prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', 'private_key_jwt')").run();

      expect(() =>
        sqlite.prepare("INSERT INTO client_secrets (id, client_auth_type, secret) VALUES ('auth-1', 'private_key_jwt', 'hash')").run(),
      ).toThrow('CHECK constraint failed');
    });

    // RFC 8705 §2: the two methods of mutual TLS are methods of the client, like private_key_jwt.
    it.each(['tls_client_auth', 'self_signed_tls_client_auth'])('should accept a %s client_auths row', (method) => {
      insertClient('rp-1');
      sqlite.prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', ?)").run(method);

      expect(sqlite.prepare('SELECT client_id, client_auth_type FROM client_auths').all()).toEqual([
        { client_id: 'rp-1', client_auth_type: method },
      ]);
    });

    // RFC 8705 §2: a client of mutual TLS proves itself with its certificate, not a secret.
    it.each(['tls_client_auth', 'self_signed_tls_client_auth'])('should reject a client secret for a %s row', (method) => {
      insertClient('rp-1');
      sqlite.prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', ?)").run(method);

      expect(() =>
        sqlite.prepare("INSERT INTO client_secrets (id, client_auth_type, secret) VALUES ('auth-1', ?, 'hash')").run(method),
      ).toThrow('CHECK constraint failed');
    });

    // packages/cli/README.md: a database created before the methods of mutual TLS creates client_auths and
    // client_secrets again with these statements, and keeps their rows.
    it('should accept a method of mutual TLS, with the rows kept, after client_auths and client_secrets are created again', () => {
      sqlite.exec('DROP TABLE client_secrets; DROP TABLE client_auths;');
      sqlite.exec(CLIENT_AUTH_TABLES_BEFORE_MUTUAL_TLS);
      insertClient('rp-1');
      sqlite.prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', 'client_secret_basic')").run();
      sqlite.prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-2', 'rp-1', 'private_key_jwt')").run();
      sqlite.prepare("INSERT INTO client_secrets (id, client_auth_type, secret) VALUES ('auth-1', 'client_secret_basic', 'hash')").run();
      const insertMutualTls = (): unknown =>
        sqlite
          .prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-3', 'rp-1', 'self_signed_tls_client_auth')")
          .run();
      const rejectedBefore = ((): string => {
        try {
          insertMutualTls();
          return 'accepted';
        } catch (error) {
          return String(error);
        }
      })();

      sqlite.exec(`
        CREATE TABLE client_auths_copy AS SELECT * FROM client_auths;
        CREATE TABLE client_secrets_copy AS SELECT * FROM client_secrets;
        DROP TABLE client_secrets;
        DROP TABLE client_auths;
      `);
      sqlite.exec(SCHEMA_SQL);
      sqlite.exec(`
        INSERT INTO client_auths (id, client_id, client_auth_type) SELECT id, client_id, client_auth_type FROM client_auths_copy;
        INSERT INTO client_secrets (id, client_auth_type, secret) SELECT id, client_auth_type, secret FROM client_secrets_copy;
        DROP TABLE client_auths_copy;
        DROP TABLE client_secrets_copy;
      `);
      insertMutualTls();

      expect(rejectedBefore).toContain('CHECK constraint failed');
      expect(
        sqlite
          .prepare('SELECT a.id, a.client_auth_type, s.secret FROM client_auths a LEFT JOIN client_secrets s ON s.id = a.id ORDER BY a.id')
          .all(),
      ).toEqual([
        { id: 'auth-1', client_auth_type: 'client_secret_basic', secret: 'hash' },
        { id: 'auth-2', client_auth_type: 'private_key_jwt', secret: null },
        { id: 'auth-3', client_auth_type: 'self_signed_tls_client_auth', secret: null },
      ]);
      expect(tableNames()).not.toContain('client_auths_copy');
      expect(tableNames()).not.toContain('client_secrets_copy');
    });

    it('should reject a client_auth_type the OP does not support', () => {
      insertClient('rp-1');

      expect(() =>
        sqlite
          .prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', 'client_secret_jwt')")
          .run(),
      ).toThrow('CHECK constraint failed');
    });

    it('should keep one federated identity per account at a provider', () => {
      sqlite.prepare("INSERT INTO users (id, created_at, updated_at) VALUES ('user-1', 0, 0), ('user-2', 0, 0)").run();
      sqlite
        .prepare(
          "INSERT INTO federated_identities (id, user_id, provider, provider_sub, created_at, updated_at) VALUES ('fi-1', 'user-1', 'google', 'sub-1', 0, 0)",
        )
        .run();

      expect(() =>
        sqlite
          .prepare(
            "INSERT INTO federated_identities (id, user_id, provider, provider_sub, created_at, updated_at) VALUES ('fi-2', 'user-2', 'google', 'sub-1', 0, 0)",
          )
          .run(),
      ).toThrow('UNIQUE constraint failed: federated_identities.provider, federated_identities.provider_sub');
    });
  });

  describe('Foreign Keys', () => {
    it('should remove the rows of a client when the client is deleted', () => {
      insertClient('rp-1');
      sqlite
        .prepare("INSERT INTO client_auths (id, client_id, client_auth_type) VALUES ('auth-1', 'rp-1', 'client_secret_basic')")
        .run();
      sqlite
        .prepare("INSERT INTO client_secrets (id, client_auth_type, secret) VALUES ('auth-1', 'client_secret_basic', 'hash')")
        .run();
      sqlite.prepare("INSERT INTO client_redirect_uris (id, client_id, value) VALUES ('uri-1', 'rp-1', 'https://rp.example.com/cb')").run();
      sqlite.prepare("INSERT INTO client_jwks (id, client_id, purpose, jwk) VALUES ('jwk-1', 'rp-1', 'request_object', '{}')").run();
      sqlite.prepare("INSERT INTO client_response_types (id, client_id, response_type) VALUES ('rt-1', 'rp-1', 'id_token')").run();

      sqlite.prepare("DELETE FROM clients WHERE id = 'rp-1'").run();

      const counts = sqlite
        .prepare(
          'SELECT (SELECT COUNT(*) FROM client_auths) AS auths, (SELECT COUNT(*) FROM client_secrets) AS secrets, ' +
            '(SELECT COUNT(*) FROM client_redirect_uris) AS redirect_uris, (SELECT COUNT(*) FROM client_jwks) AS jwks, ' +
            '(SELECT COUNT(*) FROM client_response_types) AS response_types',
        )
        .all();
      expect(counts).toEqual([{ auths: 0, secrets: 0, redirect_uris: 0, jwks: 0, response_types: 0 }]);
    });

    it('should keep a code without its transaction when the transaction is deleted', () => {
      insertTransaction('txn-1');
      sqlite
        .prepare("INSERT INTO codes (id, transaction_id, expired_at, grant_id, payload) VALUES ('code-hash', 'txn-1', 60, 'grant-1', '{}')")
        .run();

      sqlite.prepare("DELETE FROM transactions WHERE transaction_id = 'txn-1'").run();

      expect(sqlite.prepare('SELECT id, transaction_id FROM codes').all()).toEqual([{ id: 'code-hash', transaction_id: null }]);
    });

    it('should remove the authentication request of a transaction when the transaction is deleted', () => {
      insertTransaction('txn-1');
      sqlite
        .prepare(
          "INSERT INTO authentication_requests (transaction_id, client_id, redirect_uri, response_type, payload) VALUES ('txn-1', 'rp-1', 'https://rp.example.com/cb', 'code', '{}')",
        )
        .run();

      sqlite.prepare("DELETE FROM transactions WHERE transaction_id = 'txn-1'").run();

      expect(sqlite.prepare('SELECT COUNT(*) AS count FROM authentication_requests').all()).toEqual([{ count: 0 }]);
    });
  });
});
