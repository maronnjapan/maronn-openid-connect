import {
  TokenError,
  TokenErrorCode,
  type AccessTokenInfo,
  type AuthTransaction,
  type AuthorizationCodeData,
  type AuthorizationCodeInfo,
  type ClaimsParameter,
  type RefreshTokenInfo,
  type UserClaims,
} from '../../core/index.js';
import type {
  AccessTokenStorage,
  AuthSessionInfo,
  AuthSessionStorage,
  AuthorizationCodeStorage,
  BrowserSessionInfo,
  BrowserSessionStorage,
  ConsentStorage,
  DynamicallyRegisteredClientStore,
  ProviderStores,
  PushedAuthorizationRecord,
  PushedAuthorizationRequestStore,
  RefreshTokenStorage,
  TransactionStorage,
  UpstreamLoginStorage,
  ClientAssertionJtiStorage,
  UserStorage,
} from '../../store.js';
import type { ClientRegistration } from '../../config.js';
import type { SqlDatabase } from './database.js';
import { verifyPassword } from './users.js';

const TRANSACTION_KEY_PREFIX = 'auth_txn:';

const IN_PROGRESS = "('requested', 'upstream_pending', 'authenticated')";

export function createProviderStores(db: SqlDatabase): ProviderStores {
  // [^db.sql.stores.1]
  const transactionStore: TransactionStorage = {
    async get(key) {
      const [row] = await db.all<TransactionRow>({
        sql:
          'SELECT t.created_at, t.expired_at, t.payload AS transaction_payload, r.client_id, ' +
          'r.redirect_uri, r.state, r.nonce, r.code_challenge, r.code_challenge_method, ' +
          'r.response_type, r.scope, r.response_mode, r.prompt, r.max_age, r.ui_locales, ' +
          'r.claims_locales, r.id_token_hint, r.login_hint, r.acr_values, r.claims, ' +
          'r.payload AS request_payload FROM transactions t ' +
          'JOIN authentication_requests r ON r.transaction_id = t.transaction_id ' +
          'WHERE t.transaction_id = ? AND t.status IN ' + IN_PROGRESS + ' AND t.expired_at > ?',
        params: [withoutPrefix(key, TRANSACTION_KEY_PREFIX), nowSeconds()],
      });
      if (!row) return null;
      const transaction: StoredTransaction = {
        ...(JSON.parse(row.request_payload) as OtherRequestParameters),
        ...(JSON.parse(row.transaction_payload) as TransactionPayload),
        clientId: row.client_id,
        redirectUri: row.redirect_uri,
        responseType: row.response_type,
        scope: row.scope ?? '',
        createdAt: Number(row.created_at) * 1000,
        expiresAt: Number(row.expired_at) * 1000,
      };
      if (row.state !== null) transaction.state = row.state;
      if (row.nonce !== null) transaction.nonce = row.nonce;
      if (row.code_challenge !== null) transaction.codeChallenge = row.code_challenge;
      if (row.code_challenge_method !== null) {
        transaction.codeChallengeMethod = row.code_challenge_method as 'S256';
      }
      if (row.response_mode !== null) transaction.responseMode = row.response_mode;
      if (row.prompt !== null) transaction.prompt = row.prompt;
      if (row.max_age !== null) transaction.maxAge = Number(row.max_age);
      if (row.ui_locales !== null) transaction.uiLocales = row.ui_locales;
      if (row.claims_locales !== null) transaction.claimsLocales = row.claims_locales;
      if (row.id_token_hint !== null) transaction.idTokenHint = row.id_token_hint;
      if (row.login_hint !== null) transaction.loginHint = row.login_hint;
      if (row.acr_values !== null) transaction.acrValues = row.acr_values;
      if (row.claims !== null) transaction.claims = JSON.parse(row.claims) as ClaimsParameter;
      return transaction;
    },
    async put(key, value, _ttlSeconds) {
      const transactionId = withoutPrefix(key, TRANSACTION_KEY_PREFIX);
      const {
        clientId,
        redirectUri,
        state,
        nonce,
        codeChallenge,
        codeChallengeMethod,
        responseType,
        scope,
        responseMode,
        prompt,
        maxAge,
        uiLocales,
        claimsLocales,
        idTokenHint,
        loginHint,
        acrValues,
        claims,
        createdAt,
        expiresAt,
        csrfToken,
        failedAttempts,
        bindingHash,
        ...otherParameters
      } = value as StoredTransaction;
      await db.run({
        sql:
          'INSERT INTO transactions (transaction_id, status, created_at, expired_at, payload) ' +
          "VALUES (?, 'requested', ?, ?, ?) " +
          'ON CONFLICT (transaction_id) DO UPDATE SET expired_at = excluded.expired_at, payload = excluded.payload',
        params: [
          transactionId,
          Math.floor(createdAt / 1000),
          Math.ceil(expiresAt / 1000),
          JSON.stringify({ csrfToken, failedAttempts, bindingHash }),
        ],
      });
      await db.run({
        sql:
          'INSERT INTO authentication_requests (transaction_id, client_id, redirect_uri, state, nonce, ' +
          'code_challenge, code_challenge_method, response_type, scope, response_mode, prompt, max_age, ' +
          'ui_locales, claims_locales, id_token_hint, login_hint, acr_values, claims, payload) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
          'ON CONFLICT (transaction_id) DO UPDATE SET client_id = excluded.client_id, ' +
          'redirect_uri = excluded.redirect_uri, state = excluded.state, nonce = excluded.nonce, ' +
          'code_challenge = excluded.code_challenge, code_challenge_method = excluded.code_challenge_method, ' +
          'response_type = excluded.response_type, scope = excluded.scope, ' +
          'response_mode = excluded.response_mode, prompt = excluded.prompt, max_age = excluded.max_age, ' +
          'ui_locales = excluded.ui_locales, claims_locales = excluded.claims_locales, ' +
          'id_token_hint = excluded.id_token_hint, login_hint = excluded.login_hint, ' +
          'acr_values = excluded.acr_values, claims = excluded.claims, payload = excluded.payload',
        params: [
          transactionId,
          clientId,
          redirectUri,
          state ?? null,
          nonce ?? null,
          codeChallenge ?? null,
          codeChallengeMethod ?? null,
          responseType,
          scope,
          responseMode ?? null,
          prompt ?? null,
          maxAge ?? null,
          uiLocales ?? null,
          claimsLocales ?? null,
          idTokenHint ?? null,
          loginHint ?? null,
          acrValues ?? null,
          claims === undefined ? null : JSON.stringify(claims),
          JSON.stringify(otherParameters),
        ],
      });
    },
    async delete(key) {
      await db.run({
        sql: "UPDATE transactions SET status = 'failed' WHERE transaction_id = ? AND status IN " + IN_PROGRESS,
        params: [withoutPrefix(key, TRANSACTION_KEY_PREFIX)],
      });
    },
    async recordTokenIssued(transactionId) {
      await db.run({
        sql: "UPDATE transactions SET status = 'token_issued' WHERE transaction_id = ?",
        params: [transactionId],
      });
    },
  };

  const authCodeStore: AuthorizationCodeStorage = {
    async set(code, info) {
      const { code: _code, used, expiresAt, grantId, transactionId, ...payload } =
        info as AuthorizationCodeInfo & Pick<AuthorizationCodeData, 'transactionId'>;
      await db.run({
        sql:
          'INSERT INTO codes (id, transaction_id, expired_at, is_used, grant_id, payload) ' +
          'VALUES (?, ?, ?, ' + sqlBoolean(used) + ', ?, ?)',
        params: [await hashKey(code), transactionId ?? null, expiresAt, grantId, JSON.stringify(payload)],
      });
      if (transactionId !== undefined) {
        await db.run({
          sql: "UPDATE transactions SET status = 'code_issued' WHERE transaction_id = ?",
          params: [transactionId],
        });
      }
    },
    async get(code) {
      const [row] = await db.all<CodeRow>({
        sql: 'SELECT expired_at, is_used, grant_id, payload FROM codes WHERE id = ? AND expired_at > ?',
        params: [await hashKey(code), nowSeconds()],
      });
      if (!row) return undefined;
      const payload = JSON.parse(row.payload) as Omit<
        AuthorizationCodeInfo,
        'code' | 'used' | 'expiresAt' | 'grantId'
      >;
      return {
        ...payload,
        code,
        grantId: row.grant_id,
        expiresAt: Number(row.expired_at),
        used: toBoolean(row.is_used),
      };
    },
    async consume(code) {
      const { changes } = await db.run({
        sql: 'UPDATE codes SET is_used = TRUE WHERE id = ? AND is_used = FALSE',
        params: [await hashKey(code)],
      });
      if (changes === 0) {
        throw new TokenError(TokenErrorCode.InvalidGrant, 'Authorization code has already been used');
      }
    },
    async delete(code) {
      await db.run({ sql: 'DELETE FROM codes WHERE id = ?', params: [await hashKey(code)] });
    },
  };

  const deleteAccessToken = async (token: string): Promise<void> => {
    await db.run({
      sql: 'DELETE FROM access_tokens WHERE token_hash = ?',
      params: [await hashKey(token)],
    });
  };

  const accessTokenStore: AccessTokenStorage = {
    async set(token, info) {
      const { sub, scope, clientId, expiresAt, iat, issuer, jti, grantId, acr, transactionId, ...payload } = info;
      const tokenHash = await hashKey(token);
      await db.run({
        sql:
          'INSERT INTO access_tokens (id, sub, exp, iat, iss, client_id, scope, acr, transaction_id, ' +
          'token_hash, grant_id, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ' +
          'COALESCE(?, (SELECT transaction_id FROM codes WHERE grant_id = ? LIMIT 1)), ?, ?, ?)',
        params: [
          jti ?? tokenHash,
          sub,
          expiresAt,
          iat ?? null,
          issuer ?? null,
          clientId,
          joinScope(scope),
          acr ?? null,
          transactionId ?? null,
          grantId ?? null,
          tokenHash,
          grantId ?? null,
          JSON.stringify(payload),
        ],
      });
      if (grantId !== undefined) {
        await db.run({
          sql:
            "UPDATE transactions SET status = 'token_issued' WHERE status = 'code_issued' " +
            'AND transaction_id = (SELECT transaction_id FROM codes WHERE grant_id = ? LIMIT 1)',
          params: [grantId],
        });
      }
    },
    async get(token) {
      const tokenHash = await hashKey(token);
      const [row] = await db.all<AccessTokenRow>({
        sql:
          'SELECT id, sub, exp, iat, iss, client_id, scope, acr, grant_id, payload FROM access_tokens ' +
          'WHERE token_hash = ? AND exp > ?',
        params: [tokenHash, nowSeconds()],
      });
      if (!row) return undefined;
      const info: AccessTokenInfo = {
        ...(JSON.parse(row.payload) as Omit<AccessTokenInfo, AccessTokenColumn>),
        sub: row.sub,
        clientId: row.client_id,
        scope: splitScope(row.scope),
        expiresAt: Number(row.exp),
      };
      if (row.id !== tokenHash) info.jti = row.id;
      if (row.iat !== null) info.iat = Number(row.iat);
      if (row.iss !== null) info.issuer = row.iss;
      if (row.acr !== null) info.acr = row.acr;
      if (row.grant_id !== null) info.grantId = row.grant_id;
      return info;
    },
    delete: deleteAccessToken,
    revoke: deleteAccessToken,
    async revokeByGrantId(grantId) {
      await db.run({ sql: 'DELETE FROM access_tokens WHERE grant_id = ?', params: [grantId] });
    },
  };

  const deleteRefreshToken = async (token: string): Promise<void> => {
    await db.run({ sql: 'DELETE FROM refresh_tokens WHERE id = ?', params: [await hashKey(token)] });
  };

  const refreshTokenStore: RefreshTokenStorage = {
    async set(token, info) {
      const { used, expiresAt, iat, grantId, ...payload } = info;
      await db.run({
        sql:
          'INSERT INTO refresh_tokens (id, access_token_id, exp, iat, is_used, grant_id, payload) VALUES (?, ' +
          '(SELECT a.id FROM access_tokens a WHERE a.grant_id = ? AND a.iat = ? ' +
          'AND NOT EXISTS (SELECT 1 FROM refresh_tokens r WHERE r.access_token_id = a.id) ' +
          'ORDER BY a.id LIMIT 1), ?, ?, ' + sqlBoolean(used) + ', ?, ?)',
        params: [
          await hashKey(token),
          grantId,
          iat ?? null,
          expiresAt,
          iat ?? null,
          grantId,
          JSON.stringify(payload),
        ],
      });
    },
    async get(token) {
      const [row] = await db.all<RefreshTokenRow>({
        sql: 'SELECT exp, iat, is_used, grant_id, payload FROM refresh_tokens WHERE id = ? AND exp > ?',
        params: [await hashKey(token), nowSeconds()],
      });
      if (!row) return undefined;
      const info: RefreshTokenInfo = {
        ...(JSON.parse(row.payload) as Omit<RefreshTokenInfo, 'used' | 'expiresAt' | 'iat' | 'grantId'>),
        grantId: row.grant_id,
        expiresAt: Number(row.exp),
        used: toBoolean(row.is_used),
      };
      if (row.iat !== null) info.iat = Number(row.iat);
      return info;
    },
    async consume(token) {
      const { changes } = await db.run({
        sql: 'UPDATE refresh_tokens SET is_used = TRUE WHERE id = ? AND is_used = FALSE',
        params: [await hashKey(token)],
      });
      if (changes === 0) {
        throw new TokenError(TokenErrorCode.InvalidGrant, 'Refresh token has already been used');
      }
    },
    delete: deleteRefreshToken,
    revoke: deleteRefreshToken,
    async revokeByGrantId(grantId) {
      await db.run({ sql: 'DELETE FROM refresh_tokens WHERE grant_id = ?', params: [grantId] });
    },
  };

  // [^db.sql.stores.2]
  const authTypeOf = async (userId: string): Promise<string> => {
    const [row] = await db.all<{ provider: string }>({
      sql: 'SELECT provider FROM federated_identities WHERE user_id = ? ORDER BY created_at LIMIT 1',
      params: [userId],
    });
    return row?.provider ?? 'password';
  };

  // [^db.sql.stores.3]
  const authSessionStore: AuthSessionStorage = {
    async set(transactionId, info) {
      await db.run({
        sql:
          'INSERT INTO auth_users (transaction_id, user_id, auth_type, auth_time, session_id) ' +
          'VALUES (?, ?, ?, ?, ?) ' +
          'ON CONFLICT (transaction_id) DO UPDATE SET user_id = excluded.user_id, ' +
          'auth_type = excluded.auth_type, auth_time = excluded.auth_time, session_id = excluded.session_id',
        params: [transactionId, info.subject, await authTypeOf(info.subject), info.authTime, info.sessionId ?? null],
      });
      await db.run({
        sql:
          "UPDATE transactions SET status = 'authenticated' " +
          "WHERE transaction_id = ? AND status IN ('requested', 'upstream_pending')",
        params: [transactionId],
      });
    },
    async get(transactionId) {
      const [row] = await db.all<{ user_id: string; auth_time: number | string; session_id: string | null }>({
        sql: 'SELECT user_id, auth_time, session_id FROM auth_users WHERE transaction_id = ?',
        params: [transactionId],
      });
      if (!row) return undefined;
      const info: AuthSessionInfo = { subject: row.user_id, authTime: Number(row.auth_time) };
      if (row.session_id !== null) info.sessionId = row.session_id;
      return info;
    },
    async delete(transactionId) {
      await db.run({ sql: 'DELETE FROM auth_users WHERE transaction_id = ?', params: [transactionId] });
    },
  };

  const browserSessionStore: BrowserSessionStorage = {
    async set(sessionId, info) {
      if (info.loginMethods !== undefined) {
        await db.run({
          sql:
            'INSERT INTO browser_sessions (session_id, subject, auth_time, login_methods) VALUES (?, ?, ?, ?) ' +
            'ON CONFLICT (session_id) DO UPDATE SET subject = excluded.subject, auth_time = excluded.auth_time, ' +
            'login_methods = excluded.login_methods',
          params: [sessionId, info.subject, info.authTime, JSON.stringify(info.loginMethods)],
        });
        return;
      }
      // [^db.sql.stores.10]
      await db.run({ sql: 'DELETE FROM browser_sessions WHERE session_id = ?', params: [sessionId] });
      await db.run({
        sql:
          'INSERT INTO browser_sessions (session_id, subject, auth_time) VALUES (?, ?, ?) ' +
          'ON CONFLICT (session_id) DO UPDATE SET subject = excluded.subject, auth_time = excluded.auth_time',
        params: [sessionId, info.subject, info.authTime],
      });
    },
    async get(sessionId) {
      // [^db.sql.stores.11]
      const [row] = await db.all<{ subject: string; auth_time: number | string; login_methods?: string | null }>({
        sql: 'SELECT * FROM browser_sessions WHERE session_id = ?',
        params: [sessionId],
      });
      if (!row) return undefined;
      const info: BrowserSessionInfo = { subject: row.subject, authTime: Number(row.auth_time) };
      if (row.login_methods) info.loginMethods = JSON.parse(row.login_methods);
      return info;
    },
    async addClient(sessionId, clientId) {
      await db.run({
        sql: 'INSERT INTO browser_session_clients (session_id, client_id) VALUES (?, ?) ON CONFLICT DO NOTHING',
        params: [sessionId, clientId],
      });
    },
    async listClients(sessionId) {
      const rows = await db.all<{ client_id: string }>({
        sql: 'SELECT client_id FROM browser_session_clients WHERE session_id = ? ORDER BY client_id',
        params: [sessionId],
      });
      return rows.map((row) => row.client_id);
    },
    async delete(sessionId) {
      await db.run({ sql: 'DELETE FROM browser_sessions WHERE session_id = ?', params: [sessionId] });
      await db.run({ sql: 'DELETE FROM browser_session_clients WHERE session_id = ?', params: [sessionId] });
    },
  };

  const consentStore: ConsentStorage = {
    async grant(subject, clientId, scopes) {
      const unique = [...new Set(scopes)];
      if (unique.length === 0) return;
      await db.run({
        sql:
          'INSERT INTO consent_scopes (subject, client_id, scope) VALUES ' +
          unique.map(() => '(?, ?, ?)').join(', ') +
          ' ON CONFLICT DO NOTHING',
        params: unique.flatMap((scope) => [subject, clientId, scope]),
      });
    },
    async hasConsent(subject, clientId, scopes) {
      const unique = [...new Set(scopes)];
      if (unique.length === 0) return false;
      const [row] = await db.all<{ granted: number | string }>({
        sql:
          'SELECT COUNT(*) AS granted FROM consent_scopes ' +
          'WHERE subject = ? AND client_id = ? AND scope IN (' +
          unique.map(() => '?').join(', ') +
          ')',
        params: [subject, clientId, ...unique],
      });
      return Number(row?.granted ?? 0) === unique.length;
    },
    async recordGrant(subject, clientId, grantId) {
      await db.run({
        sql:
          'INSERT INTO consent_grants (subject, client_id, grant_id) VALUES (?, ?, ?) ' +
          'ON CONFLICT DO NOTHING',
        params: [subject, clientId, grantId],
      });
    },
    async revoke(subject, clientId) {
      await db.run({
        sql: 'DELETE FROM consent_scopes WHERE subject = ? AND client_id = ?',
        params: [subject, clientId],
      });
      const rows = await db.all<{ grant_id: string }>({
        sql: 'DELETE FROM consent_grants WHERE subject = ? AND client_id = ? RETURNING grant_id',
        params: [subject, clientId],
      });
      return rows.map((row) => row.grant_id);
    },
  };


  // [^db.sql.stores.4]
  const findFederatedUser = async (provider: string, providerSub: string): Promise<string | undefined> => {
    const [row] = await db.all<{ user_id: string }>({
      sql: 'SELECT user_id FROM federated_identities WHERE provider = ? AND provider_sub = ?',
      params: [provider, providerSub],
    });
    return row?.user_id;
  };

  // [^db.sql.stores.5]
  const createFederatedUser = async (provider: string, providerSub: string): Promise<string> => {
    const userId = crypto.randomUUID();
    const now = nowSeconds();
    await db.run({
      sql: 'INSERT INTO users (id, is_verified, created_at, updated_at) VALUES (?, FALSE, ?, ?)',
      params: [userId, now, now],
    });
    await db.run({
      sql:
        'INSERT INTO federated_identities (id, user_id, provider, provider_sub, created_at, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (provider, provider_sub) DO NOTHING',
      params: [crypto.randomUUID(), userId, provider, providerSub, now, now],
    });
    const linkedUserId = (await findFederatedUser(provider, providerSub)) ?? userId;
    if (linkedUserId !== userId) {
      await db.run({ sql: 'DELETE FROM users WHERE id = ?', params: [userId] });
    }
    return linkedUserId;
  };

  // [^db.sql.stores.6]
  const saveFederatedClaims = async (claims: UserClaims): Promise<void> => {
    const { sub, email, email_verified, ...otherClaims } = claims;
    await db.run({
      sql:
        'UPDATE users SET email = ?, is_verified = ' + sqlBoolean(email_verified === true) + ', ' +
        'updated_at = ?, claims = ? WHERE id = ?',
      params: [email ?? null, nowSeconds(), JSON.stringify(otherClaims), sub],
    });
  };

  // [^db.sql.stores.7]
  const userStore: UserStorage = {
    async authenticate(username, password) {
      const [row] = await db.all<UserRow & { password_hash: string | null }>({
        sql: 'SELECT email, is_verified, password_hash, claims FROM users WHERE id = ?',
        params: [username],
      });
      const passwordHash = row?.password_hash ?? null;
      if (!(await verifyPassword(password, passwordHash)) || !row || passwordHash === null) {
        return undefined;
      }
      return { ...userClaims(username, row), password: passwordHash };
    },
    async getClaims(sub) {
      const [row] = await db.all<UserRow>({
        sql: 'SELECT email, is_verified, claims FROM users WHERE id = ?',
        params: [sub],
      });
      return row ? userClaims(sub, row) : undefined;
    },
    async linkFederatedIdentity(identity) {
      const userId =
        (await findFederatedUser(identity.provider, identity.subject)) ??
        (await createFederatedUser(identity.provider, identity.subject));
      const claims: UserClaims = { ...identity.claims, sub: userId };
      await saveFederatedClaims(claims);
      return claims;
    },
  };

  // [^db.sql.stores.8]
  const upstreamLoginStore: UpstreamLoginStorage = {
    async find(nonce) {
      const [row] = await db.all<{ provider: string; transaction_id: string; expired_at: number | string }>({
        sql:
          'SELECT u.provider, u.transaction_id, t.expired_at FROM upstream_auth_requests u ' +
          'JOIN transactions t ON t.transaction_id = u.transaction_id ' +
          'WHERE u.nonce = ? AND t.expired_at > ?',
        params: [nonce, nowSeconds()],
      });
      if (!row) return undefined;
      return { provider: row.provider, transactionId: row.transaction_id, expiresAt: Number(row.expired_at) * 1000 };
    },
    async save(nonce, login) {
      await db.run({
        sql:
          'INSERT INTO upstream_auth_requests (transaction_id, provider, nonce) VALUES (?, ?, ?) ' +
          'ON CONFLICT (transaction_id) DO UPDATE SET provider = excluded.provider, nonce = excluded.nonce',
        params: [login.transactionId, login.provider, nonce],
      });
      await db.run({
        sql: "UPDATE transactions SET status = 'upstream_pending' WHERE transaction_id = ? AND status = 'requested'",
        params: [login.transactionId],
      });
    },
    async delete(nonce) {
      await db.run({ sql: 'DELETE FROM upstream_auth_requests WHERE nonce = ?', params: [nonce] });
    },
  };

  // [^db.sql.stores.9]
  const clientAssertionJtiStore: ClientAssertionJtiStorage = {
    async consume(key, expiresAt) {
      const id = await hashKey(key);
      await db.run({
        sql: 'DELETE FROM client_assertion_jtis WHERE id = ? AND expired_at <= ?',
        params: [id, nowSeconds()],
      });
      const { changes } = await db.run({
        sql: 'INSERT INTO client_assertion_jtis (id, expired_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING',
        params: [id, expiresAt],
      });
      return changes > 0;
    },
  };

  const parStore: PushedAuthorizationRequestStore = {
    async save(record) {
      await db.run({
        sql: 'DELETE FROM pushed_authorization_requests WHERE purge_after <= ?',
        params: [nowSeconds()],
      });
      const purgeAfter = Math.ceil(record.expiresAt.getTime() / 1000) + 600;
      await db.run({
        sql: `INSERT INTO pushed_authorization_requests
                (request_uri, client_id, params, created_at_ms, expires_at_ms, purge_after)
              VALUES (?, ?, ?, ?, ?, ?)`,
        params: [record.requestUri, record.clientId, JSON.stringify(record.params),
          record.createdAt.getTime(), record.expiresAt.getTime(), purgeAfter],
      });
    },
    async read(requestUri) {
      const [row] = await db.all<PushedRequestRow>({
        sql: `SELECT request_uri, client_id, params, created_at_ms, expires_at_ms
              FROM pushed_authorization_requests WHERE request_uri = ?`,
        params: [requestUri],
      });
      return pushedRequestOf(row);
    },
    async consume(requestUri) {
      const [row] = await db.all<PushedRequestRow>({
        sql: `DELETE FROM pushed_authorization_requests WHERE request_uri = ?
              RETURNING request_uri, client_id, params, created_at_ms, expires_at_ms`,
        params: [requestUri],
      });
      return pushedRequestOf(row);
    },
  };

  const dynamicClientStore: DynamicallyRegisteredClientStore = {
    async save(registration) {
      if (registration.clientSecret !== undefined) throw new Error('Store only hashed client secrets');
      await db.run({
        sql: 'INSERT INTO dynamically_registered_clients (client_id, registration) VALUES (?, ?)',
        params: [registration.clientId, JSON.stringify(registration)],
      });
    },
    async get(clientId) {
      const [row] = await db.all<{ registration: string }>({
        sql: 'SELECT registration FROM dynamically_registered_clients WHERE client_id = ?',
        params: [clientId],
      });
      return row ? JSON.parse(row.registration) as ClientRegistration : undefined;
    },
    async count() {
      const [row] = await db.all<{ total: number | string }>({
        sql: 'SELECT COUNT(*) AS total FROM dynamically_registered_clients',
        params: [],
      });
      return Number(row?.total ?? 0);
    },
    async delete(clientId) {
      await db.run({
        sql: 'DELETE FROM dynamically_registered_clients WHERE client_id = ?',
        params: [clientId],
      });
    },
  };

  return {
    parStore,
    dynamicClientStore,
    transactionStore,
    authCodeStore,
    accessTokenStore,
    refreshTokenStore,
    authSessionStore,
    browserSessionStore,
    consentStore,
    userStore,
    upstreamLoginStore,
    clientAssertionJtiStore,
  };
}

type StoredTransaction = AuthTransaction & { responseMode?: string };

type TransactionPayload = Pick<AuthTransaction, 'csrfToken' | 'failedAttempts' | 'bindingHash'>;

type OtherRequestParameters = Omit<
  StoredTransaction,
  | keyof TransactionPayload
  | 'clientId'
  | 'redirectUri'
  | 'state'
  | 'nonce'
  | 'codeChallenge'
  | 'codeChallengeMethod'
  | 'responseType'
  | 'scope'
  | 'responseMode'
  | 'prompt'
  | 'maxAge'
  | 'uiLocales'
  | 'claimsLocales'
  | 'idTokenHint'
  | 'loginHint'
  | 'acrValues'
  | 'claims'
  | 'createdAt'
  | 'expiresAt'
>;

type AccessTokenColumn =
  | 'sub'
  | 'scope'
  | 'clientId'
  | 'expiresAt'
  | 'iat'
  | 'issuer'
  | 'jti'
  | 'grantId'
  | 'acr';

interface TransactionRow {
  created_at: number | string;
  expired_at: number | string;
  transaction_payload: string;
  client_id: string;
  redirect_uri: string;
  state: string | null;
  nonce: string | null;
  code_challenge: string | null;
  code_challenge_method: string | null;
  response_type: string;
  scope: string | null;
  response_mode: string | null;
  prompt: string | null;
  max_age: number | string | null;
  ui_locales: string | null;
  claims_locales: string | null;
  id_token_hint: string | null;
  login_hint: string | null;
  acr_values: string | null;
  claims: string | null;
  request_payload: string;
}

interface CodeRow {
  expired_at: number | string;
  is_used: unknown;
  grant_id: string;
  payload: string;
}

interface AccessTokenRow {
  id: string;
  sub: string;
  exp: number | string;
  iat: number | string | null;
  iss: string | null;
  client_id: string;
  scope: string | null;
  acr: string | null;
  grant_id: string | null;
  payload: string;
}

interface RefreshTokenRow {
  exp: number | string;
  iat: number | string | null;
  is_used: unknown;
  grant_id: string;
  payload: string;
}

interface UserRow {
  email: string | null;
  is_verified: unknown;
  claims: string | null;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function userClaims(sub: string, row: UserRow): UserClaims {
  const claims: UserClaims = {
    ...(row.claims ? (JSON.parse(row.claims) as Partial<UserClaims>) : {}),
    sub,
  };
  if (row.email !== null) {
    claims.email = row.email;
    claims.email_verified = toBoolean(row.is_verified);
  }
  return claims;
}

function withoutPrefix(key: string, prefix: string): string {
  return key.startsWith(prefix) ? key.slice(prefix.length) : key;
}

function joinScope(scope: string[]): string | null {
  return scope.length > 0 ? scope.join(' ') : null;
}

function splitScope(scope: string | null): string[] {
  return scope ? scope.split(' ') : [];
}

function sqlBoolean(value: boolean): 'TRUE' | 'FALSE' {
  return value ? 'TRUE' : 'FALSE';
}

function toBoolean(value: unknown): boolean {
  return value === true || Number(value) === 1;
}

async function hashKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

interface PushedRequestRow {
  request_uri: string;
  client_id: string;
  params: string;
  created_at_ms: number | string;
  expires_at_ms: number | string;
}

function pushedRequestOf(row: PushedRequestRow | undefined): PushedAuthorizationRecord | null {
  if (!row) return null;
  return {
    requestUri: row.request_uri,
    clientId: row.client_id,
    params: JSON.parse(row.params) as Record<string, string>,
    createdAt: new Date(Number(row.created_at_ms)),
    expiresAt: new Date(Number(row.expires_at_ms)),
  };
}
